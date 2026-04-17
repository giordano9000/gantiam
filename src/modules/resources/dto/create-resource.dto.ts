import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsUUID,
  IsArray,
  MaxLength,
  Min,
  Max,
  IsDateString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateResourceDto {
  @ApiProperty({ description: 'User ID for this resource profile' })
  @IsUUID('4', { message: 'userId must be a valid UUID' })
  @IsNotEmpty()
  userId: string;

  @ApiPropertyOptional({ example: 40, description: 'Weekly capacity in hours', default: 40 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(168)
  weeklyCapacity?: number;

  @ApiPropertyOptional({ example: 100.0, description: 'Hourly rate' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  hourlyRate?: number;

  @ApiPropertyOptional({
    type: [String],
    example: ['TypeScript', 'React', 'Node.js'],
    description: 'Skill tags',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skills?: string[];

  @ApiPropertyOptional({ example: 'Engineering', description: 'Department name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  department?: string;
}

export class AllocateResourceDto {
  @ApiProperty({ description: 'Project ID to allocate resource to' })
  @IsUUID('4')
  @IsNotEmpty()
  projectId: string;

  @ApiProperty({ example: 20, description: 'Allocated hours per week' })
  @IsNumber()
  @Min(1)
  @Max(168)
  hoursPerWeek: number;

  @ApiProperty({ description: 'Allocation start date' })
  @IsDateString()
  @IsNotEmpty()
  startDate: string;

  @ApiProperty({ description: 'Allocation end date' })
  @IsDateString()
  @IsNotEmpty()
  endDate: string;

  @ApiPropertyOptional({ example: 'Lead developer on frontend work' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
