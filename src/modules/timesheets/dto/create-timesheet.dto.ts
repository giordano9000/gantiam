import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsDateString,
  IsUUID,
  MaxLength,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTimesheetDto {
  @ApiProperty({ description: 'Project ID for this time entry' })
  @IsUUID('4', { message: 'projectId must be a valid UUID' })
  @IsNotEmpty()
  projectId: string;

  @ApiPropertyOptional({ description: 'Task ID for this time entry' })
  @IsOptional()
  @IsUUID('4', { message: 'taskId must be a valid UUID' })
  taskId?: string;

  @ApiProperty({ example: '2024-02-15', description: 'Date of the time entry' })
  @IsDateString({}, { message: 'date must be a valid ISO date string' })
  @IsNotEmpty()
  date: string;

  @ApiProperty({ example: 4.5, description: 'Number of hours worked' })
  @IsNumber({}, { message: 'hours must be a number' })
  @Min(0.25, { message: 'Minimum time entry is 0.25 hours (15 minutes)' })
  @Max(24, { message: 'Maximum time entry is 24 hours' })
  hours: number;

  @ApiPropertyOptional({ example: 'Worked on homepage layout and responsive design' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: true, description: 'Whether this time is billable', default: true })
  @IsOptional()
  @IsBoolean()
  billable?: boolean;

  @ApiPropertyOptional({ example: 150.0, description: 'Hourly rate for this entry' })
  @IsOptional()
  @IsNumber({}, { message: 'rate must be a number' })
  @Min(0)
  rate?: number;
}
