import { Logger } from '@nestjs/common';
import { WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';

export interface JobResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export abstract class BaseProcessor<
  TData = unknown,
  TResult = unknown,
> extends WorkerHost {
  protected abstract readonly logger: Logger;

  /**
   * Override this method in subclasses to implement the job processing logic.
   */
  abstract process(job: Job<TData>): Promise<JobResult<TResult>>;

  /**
   * Called when the worker starts processing a job.
   * Override in subclasses for custom pre-processing logic.
   */
  protected async onStart(job: Job<TData>): Promise<void> {
    this.logger.log(
      `Processing job ${job.id} (${job.name}) - attempt ${job.attemptsMade + 1}`,
    );
  }

  /**
   * Called when a job is successfully completed.
   * Override in subclasses for custom post-processing logic.
   */
  protected async onComplete(
    job: Job<TData>,
    result: JobResult<TResult>,
  ): Promise<void> {
    this.logger.log(
      `Job ${job.id} (${job.name}) completed successfully`,
    );
    void result;
  }

  /**
   * Called when a job fails.
   * Override in subclasses for custom error handling logic.
   */
  protected async onFailed(
    job: Job<TData>,
    error: Error,
  ): Promise<void> {
    this.logger.error(
      `Job ${job.id} (${job.name}) failed on attempt ${job.attemptsMade}: ${error.message}`,
      error.stack,
    );
  }

  /**
   * Wraps the process method with lifecycle hooks and error handling.
   * Subclasses should NOT override this method; override `process` instead.
   */
  async run(job: Job<TData>): Promise<JobResult<TResult>> {
    await this.onStart(job);

    try {
      const result = await this.process(job);

      if (result.success) {
        await this.onComplete(job, result);
      } else {
        const error = new Error(result.error || 'Job returned unsuccessful result');
        await this.onFailed(job, error);
      }

      return result;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      await this.onFailed(job, err);

      return {
        success: false,
        error: err.message,
      };
    }
  }

  /**
   * Utility to update job progress (0-100).
   */
  protected async updateProgress(
    job: Job<TData>,
    progress: number,
  ): Promise<void> {
    const clampedProgress = Math.max(0, Math.min(100, progress));
    await job.updateProgress(clampedProgress);
    this.logger.debug(
      `Job ${job.id} (${job.name}) progress: ${clampedProgress}%`,
    );
  }

  /**
   * Utility to add structured log data to the job.
   */
  protected async addJobLog(
    job: Job<TData>,
    message: string,
  ): Promise<void> {
    const timestamp = new Date().toISOString();
    await job.log(`[${timestamp}] ${message}`);
  }
}
