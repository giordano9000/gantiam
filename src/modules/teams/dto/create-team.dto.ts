import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsArray,
  IsUUID,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTeamDto {
  @ApiProperty({ example: 'Frontend Squad', description: 'Team name' })
  @IsString()
  @IsNotEmpty({ message: 'Team name is required' })
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({ example: 'Responsible for all frontend development' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Initial member user IDs',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true, message: 'Each memberId must be a valid UUID' })
  memberIds?: string[];
}

export class AddTeamMemberDto {
  @ApiProperty({ description: 'User ID to add as a team member' })
  @IsUUID('4', { message: 'userId must be a valid UUID' })
  @IsNotEmpty()
  userId: string;

  @ApiPropertyOptional({ example: 'MEMBER', description: 'Role within the team' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  role?: string;
}
