import { applyDecorators, Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiQuery,
  getSchemaPath,
} from '@nestjs/swagger';

/**
 * Swagger decorator that documents a paginated endpoint.
 * Generates the proper schema for { data: T[], meta: { total, page, lastPage, perPage } }.
 *
 * Usage: @ApiPaginatedResponse(ProjectDto)
 */
export const ApiPaginatedResponse = <TModel extends Type>(model: TModel) => {
  return applyDecorators(
    ApiExtraModels(model),
    ApiQuery({ name: 'page', required: false, type: Number, description: 'Page number (1-based)' }),
    ApiQuery({ name: 'perPage', required: false, type: Number, description: 'Items per page' }),
    ApiOkResponse({
      schema: {
        allOf: [
          {
            properties: {
              data: {
                type: 'array',
                items: { $ref: getSchemaPath(model) },
              },
              meta: {
                type: 'object',
                properties: {
                  total: {
                    type: 'number',
                    example: 100,
                  },
                  page: {
                    type: 'number',
                    example: 1,
                  },
                  lastPage: {
                    type: 'number',
                    example: 10,
                  },
                  perPage: {
                    type: 'number',
                    example: 10,
                  },
                },
              },
            },
          },
        ],
      },
    }),
  );
};
