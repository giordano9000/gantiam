import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateRoleDto {
  @ApiProperty({ example: 'Project Manager' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Can manage projects and assign tasks' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    example: [
      { module: 'projects', action: 'read', resource: '*' },
      { module: 'projects', action: 'write', resource: '*' },
    ],
  })
  @IsOptional()
  @IsArray()
  permissions?: PermissionEntryDto[];
}

export class PermissionEntryDto {
  @ApiProperty({ example: 'projects' })
  @IsString()
  @IsNotEmpty()
  module: string;

  @ApiProperty({ example: 'write' })
  @IsString()
  @IsNotEmpty()
  action: string;

  @ApiProperty({ example: '*' })
  @IsString()
  @IsNotEmpty()
  resource: string;
}

export class AssignPermissionsDto {
  @ApiProperty({ example: 'clx1234567890' })
  @IsString()
  @IsNotEmpty()
  roleId: string;

  @ApiProperty({
    type: [PermissionEntryDto],
    example: [{ module: 'billing', action: 'read', resource: '*' }],
  })
  @IsArray()
  permissions: PermissionEntryDto[];
}

export class CheckPermissionDto {
  @ApiProperty({ example: 'clx0987654321' })
  @IsString()
  @IsNotEmpty()
  userId: string;

  @ApiProperty({ example: 'projects' })
  @IsString()
  @IsNotEmpty()
  module: string;

  @ApiProperty({ example: 'write' })
  @IsString()
  @IsNotEmpty()
  action: string;

  @ApiProperty({ example: 'project' })
  @IsString()
  @IsNotEmpty()
  resource: string;
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ example: 'Senior Project Manager' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ example: 'Full project management access' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
