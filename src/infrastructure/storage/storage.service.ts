import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Readable } from 'stream';
import { randomUUID } from 'crypto';

export interface UploadOptions {
  filename: string;
  mimeType: string;
  directory?: string;
  isPublic?: boolean;
  metadata?: Record<string, string>;
}

export interface UploadResult {
  key: string;
  url: string;
  size: number;
  mimeType: string;
}

export interface StorageFile {
  body: Buffer;
  mimeType: string;
  size: number;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 'local' | 's3';
  private readonly localPath: string;
  private readonly s3Client: S3Client | null = null;
  private readonly s3Bucket: string;
  private readonly maxFileSize: number;
  private readonly allowedMimeTypes: string[];

  constructor(private readonly configService: ConfigService) {
    this.driver = this.configService.get<'local' | 's3'>(
      'storage.driver',
      'local',
    );
    this.localPath = this.configService.get<string>(
      'storage.localPath',
      './uploads',
    );
    this.s3Bucket = this.configService.get<string>('storage.s3.bucket', '');
    this.maxFileSize = this.configService.get<number>(
      'storage.maxFileSize',
      10485760,
    );
    this.allowedMimeTypes = this.configService.get<string[]>(
      'storage.allowedMimeTypes',
      ['image/*', 'application/pdf'],
    );

    if (this.driver === 's3') {
      const s3Config: ConstructorParameters<typeof S3Client>[0] = {
        region: this.configService.get<string>('storage.s3.region', 'us-east-1'),
        credentials: {
          accessKeyId: this.configService.get<string>(
            'storage.s3.accessKeyId',
            '',
          ),
          secretAccessKey: this.configService.get<string>(
            'storage.s3.secretAccessKey',
            '',
          ),
        },
      };

      const endpoint = this.configService.get<string>('storage.s3.endpoint');
      if (endpoint) {
        s3Config.endpoint = endpoint;
      }

      const forcePathStyle = this.configService.get<boolean>(
        'storage.s3.forcePathStyle',
        false,
      );
      if (forcePathStyle) {
        s3Config.forcePathStyle = true;
      }

      this.s3Client = new S3Client(s3Config);
      this.logger.log('Storage initialized with S3 driver');
    } else {
      this.logger.log(`Storage initialized with local driver at ${this.localPath}`);
    }
  }

  /**
   * Upload a file from a Buffer.
   */
  async upload(
    buffer: Buffer,
    options: UploadOptions,
  ): Promise<UploadResult> {
    this.validateFile(buffer, options.mimeType);

    const key = this.generateKey(options.filename, options.directory);

    if (this.driver === 's3') {
      return this.uploadToS3(buffer, key, options);
    }

    return this.uploadToLocal(buffer, key, options);
  }

  /**
   * Download a file by its key.
   */
  async download(key: string): Promise<StorageFile> {
    if (this.driver === 's3') {
      return this.downloadFromS3(key);
    }

    return this.downloadFromLocal(key);
  }

  /**
   * Delete a file by its key.
   */
  async delete(key: string): Promise<void> {
    if (this.driver === 's3') {
      return this.deleteFromS3(key);
    }

    return this.deleteFromLocal(key);
  }

  /**
   * Get a URL for accessing the file.
   * For S3, returns a presigned URL. For local, returns a relative path.
   */
  async getUrl(key: string, expiresInSeconds: number = 3600): Promise<string> {
    if (this.driver === 's3') {
      return this.getS3Url(key, expiresInSeconds);
    }

    return this.getLocalUrl(key);
  }

  /**
   * Check if a file exists.
   */
  async exists(key: string): Promise<boolean> {
    if (this.driver === 's3') {
      return this.existsInS3(key);
    }

    return this.existsInLocal(key);
  }

  // --- S3 Operations ---

  private async uploadToS3(
    buffer: Buffer,
    key: string,
    options: UploadOptions,
  ): Promise<UploadResult> {
    if (!this.s3Client) {
      throw new Error('S3 client is not initialized');
    }

    const command = new PutObjectCommand({
      Bucket: this.s3Bucket,
      Key: key,
      Body: buffer,
      ContentType: options.mimeType,
      ACL: options.isPublic ? 'public-read' : 'private',
      Metadata: options.metadata,
    });

    await this.s3Client.send(command);

    const url = options.isPublic
      ? `https://${this.s3Bucket}.s3.amazonaws.com/${key}`
      : await this.getS3Url(key);

    this.logger.debug(`Uploaded file to S3: ${key}`);

    return {
      key,
      url,
      size: buffer.length,
      mimeType: options.mimeType,
    };
  }

  private async downloadFromS3(key: string): Promise<StorageFile> {
    if (!this.s3Client) {
      throw new Error('S3 client is not initialized');
    }

    const command = new GetObjectCommand({
      Bucket: this.s3Bucket,
      Key: key,
    });

    const response = await this.s3Client.send(command);

    if (!response.Body) {
      throw new Error(`File not found in S3: ${key}`);
    }

    const stream = response.Body as Readable;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const body = Buffer.concat(chunks);

    return {
      body,
      mimeType: response.ContentType || 'application/octet-stream',
      size: response.ContentLength || body.length,
    };
  }

  private async deleteFromS3(key: string): Promise<void> {
    if (!this.s3Client) {
      throw new Error('S3 client is not initialized');
    }

    const command = new DeleteObjectCommand({
      Bucket: this.s3Bucket,
      Key: key,
    });

    await this.s3Client.send(command);
    this.logger.debug(`Deleted file from S3: ${key}`);
  }

  private async getS3Url(
    key: string,
    expiresInSeconds: number = 3600,
  ): Promise<string> {
    if (!this.s3Client) {
      throw new Error('S3 client is not initialized');
    }

    const command = new GetObjectCommand({
      Bucket: this.s3Bucket,
      Key: key,
    });

    return getSignedUrl(this.s3Client, command, {
      expiresIn: expiresInSeconds,
    });
  }

  private async existsInS3(key: string): Promise<boolean> {
    if (!this.s3Client) {
      throw new Error('S3 client is not initialized');
    }

    try {
      const command = new HeadObjectCommand({
        Bucket: this.s3Bucket,
        Key: key,
      });
      await this.s3Client.send(command);
      return true;
    } catch {
      return false;
    }
  }

  // --- Local Operations ---

  private async uploadToLocal(
    buffer: Buffer,
    key: string,
    options: UploadOptions,
  ): Promise<UploadResult> {
    const filePath = path.join(this.localPath, key);
    const dirPath = path.dirname(filePath);

    await fs.mkdir(dirPath, { recursive: true });
    await fs.writeFile(filePath, buffer);

    this.logger.debug(`Uploaded file to local storage: ${key}`);

    return {
      key,
      url: `/storage/${key}`,
      size: buffer.length,
      mimeType: options.mimeType,
    };
  }

  private async downloadFromLocal(key: string): Promise<StorageFile> {
    const filePath = path.join(this.localPath, key);

    try {
      const body = await fs.readFile(filePath);
      const stats = await fs.stat(filePath);

      // Determine MIME type from extension
      const ext = path.extname(key).toLowerCase();
      const mimeType = this.getMimeTypeFromExtension(ext);

      return {
        body,
        mimeType,
        size: stats.size,
      };
    } catch (error) {
      throw new Error(`File not found in local storage: ${key} - ${error}`);
    }
  }

  private async deleteFromLocal(key: string): Promise<void> {
    const filePath = path.join(this.localPath, key);

    try {
      await fs.unlink(filePath);
      this.logger.debug(`Deleted file from local storage: ${key}`);
    } catch (error) {
      this.logger.warn(
        `Failed to delete file from local storage: ${key} - ${error}`,
      );
    }
  }

  private async getLocalUrl(key: string): Promise<string> {
    return `/storage/${key}`;
  }

  private async existsInLocal(key: string): Promise<boolean> {
    const filePath = path.join(this.localPath, key);

    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  // --- Utilities ---

  private generateKey(filename: string, directory?: string): string {
    const ext = path.extname(filename);
    const baseName = path.basename(filename, ext);
    const uniqueId = randomUUID();
    const sanitizedBase = baseName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const key = `${sanitizedBase}_${uniqueId}${ext}`;

    if (directory) {
      const sanitizedDir = directory.replace(/^\/+|\/+$/g, '');
      return `${sanitizedDir}/${key}`;
    }

    return key;
  }

  private validateFile(buffer: Buffer, mimeType: string): void {
    if (buffer.length > this.maxFileSize) {
      throw new Error(
        `File size ${buffer.length} exceeds maximum allowed size ${this.maxFileSize}`,
      );
    }

    if (this.allowedMimeTypes.length > 0) {
      const isAllowed = this.allowedMimeTypes.some((pattern) => {
        if (pattern.endsWith('/*')) {
          const prefix = pattern.slice(0, -1);
          return mimeType.startsWith(prefix);
        }
        return mimeType === pattern;
      });

      if (!isAllowed) {
        throw new Error(
          `MIME type "${mimeType}" is not allowed. Allowed types: ${this.allowedMimeTypes.join(', ')}`,
        );
      }
    }
  }

  private getMimeTypeFromExtension(ext: string): string {
    const mimeTypes: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.csv': 'text/csv',
      '.txt': 'text/plain',
      '.json': 'application/json',
      '.zip': 'application/zip',
    };

    return mimeTypes[ext] || 'application/octet-stream';
  }
}
