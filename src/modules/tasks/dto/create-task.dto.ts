import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsNumber,
  IsDateString,
  IsUUID,
  IsArray,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum TaskStatus {
  BACKLOG = 'BACKLOG',
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  IN_REVIEW = 'IN_REVIEW',
  DONE = 'DONE',
  CANCELLED = 'CANCELLED',
}

export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export class CreateTaskDto {
  @ApiProperty({ example: 'Design homepage mockup', description: 'Task title' })
  @IsString()
  @IsNotEmpty({ message: 'Task title is required' })
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional({ example: 'Create wireframes and high-fidelity mockups for the homepage' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiProperty({ description: 'ID of the project this task belongs to' })
  @IsUUID('4', { message: 'projectId must be a valid UUID' })
  @IsNotEmpty()
  projectId: string;

  @ApiPropertyOptional({ enum: TaskStatus, default: TaskStatus.BACKLOG })
  @IsOptional()
  @IsEnum(TaskStatus, { message: 'Invalid task status' })
  status?: TaskStatus;

  @ApiPropertyOptional({ enum: TaskPriority, default: TaskPriority.MEDIUM })
  @IsOptional()
  @IsEnum(TaskPriority, { message: 'Invalid task priority' })
  priority?: TaskPriority;

  @ApiPropertyOptional({ example: 8, description: 'Estimated hours to complete' })
  @IsOptional()
  @IsNumber({}, { message: 'estimatedHours must be a number' })
  @Min(0)
  estimatedHours?: number;

  @ApiPropertyOptional({ example: '2024-02-01', description: 'Task start date' })
  @IsOptional()
  @IsDateString({}, { message: 'startDate must be a valid ISO date string' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2024-02-15', description: 'Task due date' })
  @IsOptional()
  @IsDateString({}, { message: 'dueDate must be a valid ISO date string' })
  dueDate?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'User IDs to assign to this task',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true, message: 'Each assigneeId must be a valid UUID' })
  assigneeIds?: string[];

  @ApiPropertyOptional({ description: 'Parent task ID for subtasks' })
  @IsOptional()
  @IsUUID('4', { message: 'parentId must be a valid UUID' })
  parentId?: string;

  @ApiPropertyOptional({ description: 'Milestone ID' })
  @IsOptional()
  @IsUUID('4', { message: 'milestoneId must be a valid UUID' })
  milestoneId?: string;
}
