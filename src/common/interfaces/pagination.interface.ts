export interface PaginationMeta {
  total: number;
  page: number;
  lastPage: number;
  perPage: number;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}
