import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface StorageResult {
  key: string;
  url: string;
  size: number;
  mimetype: string;
}

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private readonly storageDriver: string;
  private readonly localPath: string;
  private readonly maxFileSize: number;
  private readonly allowedMimeTypes: string[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {
    this.storageDriver = this.configService.get<string>('storage.driver', 'local');
    this.localPath = this.configService.get<string>('storage.localPath', './uploads');
    this.maxFileSize = this.configService.get<number>('storage.maxFileSize', 10485760);
    this.allowedMimeTypes = this.configService.get<string[]>(
      'storage.allowedMimeTypes',
      ['image/*', 'application/pdf'],
    );
  }

  async upload(
    file: UploadedFile,
    entity: string,
    entityId: string,
    tenantId: string,
    userId: string,
    _description?: string,
  ) {
    // Validate file size
    if (file.size > this.maxFileSize) {
      throw new BadRequestException(
        `File size exceeds the maximum allowed size of ${this.maxFileSize} bytes`,
      );
    }

    // Validate mime type
    if (!this.isMimeTypeAllowed(file.mimetype)) {
      throw new BadRequestException(
        `File type "${file.mimetype}" is not allowed`,
      );
    }

    this.prisma.setTenantId(tenantId);

    const storageResult = await this.storeFile(file, tenantId);

    // The File model has: filename, originalName, mimeType, size, path, storageDriver,
    // entity, entityId, uploadedBy, tenantId, projectId, taskId
    const fileRecord = await this.prisma.file.create({
      data: {
        tenantId,
        entity,
        entityId,
        filename: path.basename(storageResult.key),
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        path: storageResult.key,
        storageDriver: this.storageDriver,
        uploadedBy: userId,
      },
    });

    this.eventEmitter.emit('file.uploaded', {
      fileId: fileRecord.id,
      tenantId,
      userId,
      entity,
      entityId,
      originalName: file.originalname,
    });

    this.logger.log(
      `File "${file.originalname}" uploaded for ${entity}:${entityId}`,
    );

    return fileRecord;
  }

  async download(
    fileId: string,
    tenantId: string,
  ): Promise<{ buffer: Buffer; filename: string; mimetype: string }> {
    this.prisma.setTenantId(tenantId);

    const fileRecord = await this.prisma.file.findFirst({
      where: { id: fileId },
    });

    if (!fileRecord) {
      throw new NotFoundException(`File ${fileId} not found`);
    }

    const buffer = await this.retrieveFile(fileRecord.path);

    return {
      buffer,
      filename: fileRecord.originalName,
      mimetype: fileRecord.mimeType,
    };
  }

  async delete(fileId: string, tenantId: string, userId: string): Promise<void> {
    this.prisma.setTenantId(tenantId);

    const fileRecord = await this.prisma.file.findFirst({
      where: { id: fileId },
    });

    if (!fileRecord) {
      throw new NotFoundException(`File ${fileId} not found`);
    }

    await this.removeFile(fileRecord.path);

    await this.prisma.file.delete({
      where: { id: fileId },
    });

    this.eventEmitter.emit('file.deleted', {
      fileId,
      tenantId,
      userId,
      entity: fileRecord.entity,
      entityId: fileRecord.entityId,
      originalName: fileRecord.originalName,
    });

    this.logger.log(`File "${fileRecord.originalName}" deleted`);
  }

  async listByEntity(
    entity: string,
    entityId: string,
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    return this.prisma.file.findMany({
      where: { entity, entityId },
      include: {
        uploader: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // --- Storage abstraction ---

  private async storeFile(
    file: UploadedFile,
    tenantId: string,
  ): Promise<StorageResult> {
    if (this.storageDriver === 's3') {
      return this.storeToS3(file, tenantId);
    }
    return this.storeLocally(file, tenantId);
  }

  private async storeLocally(
    file: UploadedFile,
    tenantId: string,
  ): Promise<StorageResult> {
    const hash = crypto.randomBytes(16).toString('hex');
    const ext = path.extname(file.originalname);
    const key = `${tenantId}/${hash}${ext}`;
    const fullPath = path.join(this.localPath, key);

    const dir = path.dirname(fullPath);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(fullPath, file.buffer);

    return {
      key,
      url: `/files/download/${key}`,
      size: file.size,
      mimetype: file.mimetype,
    };
  }

  private async storeToS3(
    file: UploadedFile,
    tenantId: string,
  ): Promise<StorageResult> {
    // S3 implementation using AWS SDK
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');

    const s3Config = {
      region: this.configService.get<string>('storage.s3.region', 'us-east-1'),
      credentials: {
        accessKeyId: this.configService.get<string>('storage.s3.accessKeyId', ''),
        secretAccessKey: this.configService.get<string>('storage.s3.secretAccessKey', ''),
      },
      ...(this.configService.get<string>('storage.s3.endpoint')
        ? {
            endpoint: this.configService.get<string>('storage.s3.endpoint'),
            forcePathStyle: this.configService.get<boolean>('storage.s3.forcePathStyle', false),
          }
        : {}),
    };

    const client = new S3Client(s3Config);
    const bucket = this.configService.get<string>('storage.s3.bucket', '');
    const hash = crypto.randomBytes(16).toString('hex');
    const ext = path.extname(file.originalname);
    const key = `${tenantId}/${hash}${ext}`;

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }),
    );

    return {
      key,
      url: `https://${bucket}.s3.amazonaws.com/${key}`,
      size: file.size,
      mimetype: file.mimetype,
    };
  }

  private async retrieveFile(key: string): Promise<Buffer> {
    if (this.storageDriver === 's3') {
      return this.retrieveFromS3(key);
    }
    return this.retrieveLocally(key);
  }

  private async retrieveLocally(key: string): Promise<Buffer> {
    const fullPath = path.join(this.localPath, key);
    return fs.promises.readFile(fullPath);
  }

  private async retrieveFromS3(key: string): Promise<Buffer> {
    const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');

    const s3Config = {
      region: this.configService.get<string>('storage.s3.region', 'us-east-1'),
      credentials: {
        accessKeyId: this.configService.get<string>('storage.s3.accessKeyId', ''),
        secretAccessKey: this.configService.get<string>('storage.s3.secretAccessKey', ''),
      },
      ...(this.configService.get<string>('storage.s3.endpoint')
        ? {
            endpoint: this.configService.get<string>('storage.s3.endpoint'),
            forcePathStyle: this.configService.get<boolean>('storage.s3.forcePathStyle', false),
          }
        : {}),
    };

    const client = new S3Client(s3Config);
    const bucket = this.configService.get<string>('storage.s3.bucket', '');

    const response = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );

    const stream = response.Body as NodeJS.ReadableStream;
    const chunks: Buffer[] = [];

    return new Promise<Buffer>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
    });
  }

  private async removeFile(key: string): Promise<void> {
    if (this.storageDriver === 's3') {
      await this.removeFromS3(key);
    } else {
      await this.removeLocally(key);
    }
  }

  private async removeLocally(key: string): Promise<void> {
    const fullPath = path.join(this.localPath, key);
    await fs.promises.unlink(fullPath).catch(() => {
      this.logger.warn(`File not found on disk: ${fullPath}`);
    });
  }

  private async removeFromS3(key: string): Promise<void> {
    const { S3Client, DeleteObjectCommand } = await import('@aws-sdk/client-s3');

    const s3Config = {
      region: this.configService.get<string>('storage.s3.region', 'us-east-1'),
      credentials: {
        accessKeyId: this.configService.get<string>('storage.s3.accessKeyId', ''),
        secretAccessKey: this.configService.get<string>('storage.s3.secretAccessKey', ''),
      },
      ...(this.configService.get<string>('storage.s3.endpoint')
        ? {
            endpoint: this.configService.get<string>('storage.s3.endpoint'),
            forcePathStyle: this.configService.get<boolean>('storage.s3.forcePathStyle', false),
          }
        : {}),
    };

    const client = new S3Client(s3Config);
    const bucket = this.configService.get<string>('storage.s3.bucket', '');

    await client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: key }),
    );
  }

  private isMimeTypeAllowed(mimetype: string): boolean {
    return this.allowedMimeTypes.some((pattern) => {
      if (pattern.endsWith('/*')) {
        const prefix = pattern.slice(0, -2);
        return mimetype.startsWith(prefix);
      }
      return mimetype === pattern;
    });
  }
}
