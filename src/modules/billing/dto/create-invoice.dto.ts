import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsDateString,
  IsNumber,
  IsEnum,
  Min,
  Max,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export enum InvoiceCurrency {
  USD = 'USD',
  EUR = 'EUR',
  GBP = 'GBP',
  CAD = 'CAD',
  AUD = 'AUD',
}

export class InvoiceLineItemDto {
  @ApiProperty({ example: 'Backend development - Sprint 12' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description: string;

  @ApiProperty({ example: 8 })
  @IsNumber()
  @Min(0)
  quantity: number;

  @ApiProperty({ example: 150.0 })
  @IsNumber()
  @Min(0)
  unitPrice: number;

  @ApiPropertyOptional({ example: 'hours' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unit?: string;
}

export class CreateInvoiceDto {
  @ApiProperty({ example: 'clx1234567890' })
  @IsString()
  @IsNotEmpty()
  clientId: string;

  @ApiProperty({ example: 'clx0987654321' })
  @IsString()
  @IsNotEmpty()
  projectId: string;

  @ApiProperty({ type: [InvoiceLineItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineItemDto)
  items: InvoiceLineItemDto[];

  @ApiProperty({ example: '2026-04-01' })
  @IsDateString()
  issueDate: string;

  @ApiProperty({ example: '2026-05-01' })
  @IsDateString()
  dueDate: string;

  @ApiPropertyOptional({ example: 10, description: 'Tax rate as a percentage' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  taxRate?: number;

  @ApiPropertyOptional({ example: 'Payment due within 30 days' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ enum: InvoiceCurrency, default: InvoiceCurrency.USD })
  @IsOptional()
  @IsEnum(InvoiceCurrency)
  currency?: InvoiceCurrency;
}

export class CreateInvoiceFromTimesheetsDto {
  @ApiProperty({ example: 'clx0987654321' })
  @IsString()
  @IsNotEmpty()
  projectId: string;

  @ApiProperty({ example: '2026-03-01' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2026-03-31' })
  @IsDateString()
  endDate: string;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  taxRate?: number;

  @ApiPropertyOptional({ example: 'Invoice generated from timesheets' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ enum: InvoiceCurrency, default: InvoiceCurrency.USD })
  @IsOptional()
  @IsEnum(InvoiceCurrency)
  currency?: InvoiceCurrency;
}

export class UpdateInvoiceStatusDto {
  @ApiProperty({
    example: 'SENT',
    enum: ['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED', 'VOID'],
  })
  @IsString()
  @IsNotEmpty()
  status: string;

  @ApiPropertyOptional({ example: 'Marked as paid via bank transfer' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
