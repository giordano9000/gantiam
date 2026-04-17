import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  IsEnum,
  IsNumber,
  MaxLength,
  Min,
  IsUrl,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum ClientStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  PROSPECT = 'PROSPECT',
  ARCHIVED = 'ARCHIVED',
}

export class CreateClientDto {
  @ApiProperty({ example: 'Acme Corporation', description: 'Client name' })
  @IsString()
  @IsNotEmpty({ message: 'Client name is required' })
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({ example: 'contact@acme.com', description: 'Primary email' })
  @IsOptional()
  @IsEmail({}, { message: 'Please provide a valid email address' })
  email?: string;

  @ApiPropertyOptional({ example: '+1-555-0100', description: 'Phone number' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @ApiPropertyOptional({ example: 'Acme Corp', description: 'Company name' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  company?: string;

  @ApiPropertyOptional({ example: '123 Main Street', description: 'Street address' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({ example: 'New York', description: 'City' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ example: 'US', description: 'Country code or name' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional({ example: 'https://acme.com', description: 'Website URL' })
  @IsOptional()
  @IsUrl({}, { message: 'Please provide a valid URL' })
  website?: string;

  @ApiPropertyOptional({ example: 'Key account, prefers email communication' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ enum: ClientStatus, default: ClientStatus.ACTIVE })
  @IsOptional()
  @IsEnum(ClientStatus, { message: 'Invalid client status' })
  status?: ClientStatus;

  @ApiPropertyOptional({ example: 150.0, description: 'Default billing rate per hour' })
  @IsOptional()
  @IsNumber({}, { message: 'billingRate must be a number' })
  @Min(0)
  billingRate?: number;

  @ApiPropertyOptional({ example: 'USD', description: 'Billing currency' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;
}

export class CreateClientContactDto {
  @ApiProperty({ example: 'Jane Smith', description: 'Contact name' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({ example: 'jane.smith@acme.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+1-555-0101' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @ApiPropertyOptional({ example: 'CTO', description: 'Job title or role' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  role?: string;

  @ApiPropertyOptional({ example: true, description: 'Whether this is the primary contact' })
  @IsOptional()
  isPrimary?: boolean;
}
