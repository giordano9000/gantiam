import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCommentDto {
  @ApiProperty({ example: 'task', description: 'Entity type this comment belongs to' })
  @IsString()
  @IsNotEmpty()
  entity: string;

  @ApiProperty({ example: 'clx1234567890', description: 'ID of the entity' })
  @IsString()
  @IsNotEmpty()
  entityId: string;

  @ApiProperty({
    example: 'This looks good! @john.doe can you review the last section?',
    description: 'Comment body. Use @username to mention users.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  body: string;

  @ApiPropertyOptional({
    example: 'clx5555555555',
    description: 'Parent comment ID for threaded replies',
  })
  @IsOptional()
  @IsString()
  parentId?: string;
}

export class UpdateCommentDto {
  @ApiProperty({ example: 'Updated comment text @jane.doe' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  body: string;
}
