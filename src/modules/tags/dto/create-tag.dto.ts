import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTagDto {
  @ApiProperty({ example: 'urgent' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: '#EF4444', description: 'Hex color code' })
  @IsOptional()
  @IsString()
  @Matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, {
    message: 'Color must be a valid hex code (e.g., #FF0000)',
  })
  color?: string;

  @ApiPropertyOptional({ example: 'priority' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;
}

export class UpdateTagDto {
  @ApiPropertyOptional({ example: 'critical' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ example: '#DC2626' })
  @IsOptional()
  @IsString()
  @Matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, {
    message: 'Color must be a valid hex code (e.g., #FF0000)',
  })
  color?: string;

  @ApiPropertyOptional({ example: 'severity' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;
}

export class AssignTagDto {
  @ApiProperty({ example: 'clx1234567890' })
  @IsString()
  @IsNotEmpty()
  tagId: string;

  @ApiProperty({ example: 'task' })
  @IsString()
  @IsNotEmpty()
  entity: string;

  @ApiProperty({ example: 'clx0987654321' })
  @IsString()
  @IsNotEmpty()
  entityId: string;
}
