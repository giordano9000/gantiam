import {
  PipeTransform,
  Injectable,
  BadRequestException,
  ArgumentMetadata,
} from '@nestjs/common';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class ParseUUIDPipe implements PipeTransform<string, string> {
  constructor(private readonly paramName?: string) {}

  transform(value: string, metadata: ArgumentMetadata): string {
    if (!UUID_V4_REGEX.test(value)) {
      const field = this.paramName || metadata.data || 'value';
      throw new BadRequestException(
        `Validation failed: "${field}" must be a valid UUID`,
      );
    }

    return value;
  }
}
