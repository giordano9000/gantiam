import { PaginatedResult } from '@common/interfaces';

const DEFAULT_PAGE = 1;
const DEFAULT_PER_PAGE = 10;
const MAX_PER_PAGE = 100;

interface PaginateArgs {
  where?: Record<string, unknown>;
  orderBy?: Record<string, unknown> | Record<string, unknown>[];
  include?: Record<string, unknown>;
  select?: Record<string, unknown>;
}

interface PrismaModel {
  findMany(args: Record<string, unknown>): Promise<unknown[]>;
  count(args: Record<string, unknown>): Promise<number>;
}

/**
 * Generic pagination utility for Prisma models.
 *
 * @param model - The Prisma model delegate (e.g., prisma.project)
 * @param args - Query arguments (where, orderBy, include, select)
 * @param page - Page number (1-based). Defaults to 1.
 * @param perPage - Items per page. Defaults to 10, max 100.
 * @returns PaginatedResult with data and meta information.
 *
 * Usage:
 * ```ts
 * const result = await paginate(this.prisma.project, { where: { tenantId } }, 1, 20);
 * ```
 */
export async function paginate<T>(
  model: PrismaModel,
  args: PaginateArgs = {},
  page: number = DEFAULT_PAGE,
  perPage: number = DEFAULT_PER_PAGE,
): Promise<PaginatedResult<T>> {
  const currentPage = Math.max(1, Math.floor(page));
  const itemsPerPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(perPage)));
  const skip = (currentPage - 1) * itemsPerPage;

  const { where, orderBy, include, select } = args;

  const [data, total] = await Promise.all([
    model.findMany({
      ...(where && { where }),
      ...(orderBy && { orderBy }),
      ...(include && { include }),
      ...(select && { select }),
      skip,
      take: itemsPerPage,
    }),
    model.count({
      ...(where && { where }),
    }),
  ]);

  const lastPage = Math.max(1, Math.ceil(total / itemsPerPage));

  return {
    data: data as T[],
    meta: {
      total,
      page: currentPage,
      lastPage,
      perPage: itemsPerPage,
    },
  };
}
