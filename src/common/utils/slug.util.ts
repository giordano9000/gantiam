/**
 * Generates a URL-safe slug from a given string.
 *
 * - Converts to lowercase
 * - Replaces non-alphanumeric characters with hyphens
 * - Collapses consecutive hyphens
 * - Trims leading/trailing hyphens
 *
 * @param input - The string to slugify
 * @returns A URL-safe slug
 *
 * Usage:
 * ```ts
 * generateSlug('My Project Name!') // => 'my-project-name'
 * generateSlug('  Hello   World  ') // => 'hello-world'
 * ```
 */
export function generateSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Strip diacritics
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-') // Replace non-alphanumeric with hyphens
    .replace(/-+/g, '-') // Collapse consecutive hyphens
    .replace(/^-|-$/g, ''); // Trim leading/trailing hyphens
}

/**
 * Generates a unique slug by appending a short random suffix.
 *
 * @param input - The string to slugify
 * @returns A unique URL-safe slug with a random suffix
 */
export function generateUniqueSlug(input: string): string {
  const baseSlug = generateSlug(input);
  const suffix = Math.random().toString(36).substring(2, 8);
  return `${baseSlug}-${suffix}`;
}
