import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UploadFileDto {
  @ApiProperty({ example: 'project' })
  @IsString()
  @IsNotEmpty()
  entity: string;

  @ApiProperty({ example: 'clx1234567890' })
  @IsString()
  @IsNotEmpty()
  entityId: string;

  @ApiPropertyOptional({ example: 'Project specification document' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class ListFilesQueryDto {
  @ApiProperty({ example: 'project' })
  @IsString()
  @IsNotEmpty()
  entity: string;

  @ApiProperty({ example: 'clx1234567890' })
  @IsString()
  @IsNotEmpty()
  entityId: string;
}
