import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import * as Handlebars from 'handlebars';

export interface EmailOptions {
  to: string;
  subject: string;
  template: string;
  context: Record<string, unknown>;
  from?: string;
  cc?: string;
  bcc?: string;
  attachments?: Array<{
    filename: string;
    content: Buffer | string;
    contentType?: string;
  }>;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter;
  private readonly defaultFrom: string;
  private readonly templates = new Map<string, Handlebars.TemplateDelegate>();

  constructor(private readonly configService: ConfigService) {
    this.defaultFrom = `${this.configService.get<string>('mail.fromName', 'SaaS Platform')} <${this.configService.get<string>('mail.from', 'noreply@saas-platform.com')}>`;

    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('mail.host', 'localhost'),
      port: this.configService.get<number>('mail.port', 587),
      secure: this.configService.get<boolean>('mail.secure', false),
      auth: {
        user: this.configService.get<string>('mail.user'),
        pass: this.configService.get<string>('mail.password'),
      },
    });

    this.registerDefaultTemplates();
  }

  private registerDefaultTemplates(): void {
    this.registerTemplate(
      'notification',
      `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background-color: #f5f5f5; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .card { background: white; border-radius: 8px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.12); }
    .header { font-size: 20px; font-weight: 600; color: #1a1a1a; margin-bottom: 16px; }
    .body { font-size: 14px; color: #4a4a4a; line-height: 1.6; }
    .action { display: inline-block; margin-top: 24px; padding: 12px 24px; background-color: #2563eb; color: white; text-decoration: none; border-radius: 6px; font-weight: 500; }
    .footer { margin-top: 32px; font-size: 12px; color: #9ca3af; text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <div class="header">{{title}}</div>
      <div class="body">{{{body}}}</div>
      {{#if actionUrl}}
      <a href="{{actionUrl}}" class="action">{{actionText}}</a>
      {{/if}}
    </div>
    <div class="footer">
      <p>{{appName}}</p>
      <p>You are receiving this email because of your notification preferences.</p>
    </div>
  </div>
</body>
</html>`,
    );

    this.registerTemplate(
      'invoice',
      `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background-color: #f5f5f5; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .card { background: white; border-radius: 8px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.12); }
    .header { font-size: 20px; font-weight: 600; color: #1a1a1a; margin-bottom: 16px; }
    .amount { font-size: 28px; font-weight: 700; color: #2563eb; margin: 16px 0; }
    .detail { font-size: 14px; color: #4a4a4a; margin: 4px 0; }
    .action { display: inline-block; margin-top: 24px; padding: 12px 24px; background-color: #2563eb; color: white; text-decoration: none; border-radius: 6px; font-weight: 500; }
    .footer { margin-top: 32px; font-size: 12px; color: #9ca3af; text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <div class="header">Invoice {{invoiceNumber}}</div>
      <div class="amount">{{currency}} {{total}}</div>
      <div class="detail">Client: {{clientName}}</div>
      <div class="detail">Due Date: {{dueDate}}</div>
      <div class="detail">Status: {{status}}</div>
      {{#if actionUrl}}
      <a href="{{actionUrl}}" class="action">View Invoice</a>
      {{/if}}
    </div>
    <div class="footer">
      <p>{{appName}}</p>
    </div>
  </div>
</body>
</html>`,
    );

    this.registerTemplate(
      'welcome',
      `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background-color: #f5f5f5; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .card { background: white; border-radius: 8px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.12); }
    .header { font-size: 24px; font-weight: 600; color: #1a1a1a; margin-bottom: 16px; }
    .body { font-size: 14px; color: #4a4a4a; line-height: 1.6; }
    .action { display: inline-block; margin-top: 24px; padding: 12px 24px; background-color: #2563eb; color: white; text-decoration: none; border-radius: 6px; font-weight: 500; }
    .footer { margin-top: 32px; font-size: 12px; color: #9ca3af; text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <div class="header">Welcome to {{appName}}, {{firstName}}!</div>
      <div class="body">
        <p>Your account has been created successfully. You can now start using the platform.</p>
        <p>Here are a few things to get you started:</p>
        <ul>
          <li>Set up your profile</li>
          <li>Create your first project</li>
          <li>Invite your team members</li>
        </ul>
      </div>
      <a href="{{dashboardUrl}}" class="action">Go to Dashboard</a>
    </div>
    <div class="footer">
      <p>{{appName}}</p>
    </div>
  </div>
</body>
</html>`,
    );
  }

  registerTemplate(name: string, source: string): void {
    this.templates.set(name, Handlebars.compile(source));
  }

  async send(options: EmailOptions): Promise<void> {
    try {
      const template = this.templates.get(options.template);
      if (!template) {
        throw new Error(`Email template "${options.template}" not found`);
      }

      const html = template({
        ...options.context,
        appName: this.configService.get<string>('app.name', 'SaaS Platform'),
      });

      await this.transporter.sendMail({
        from: options.from ?? this.defaultFrom,
        to: options.to,
        cc: options.cc,
        bcc: options.bcc,
        subject: options.subject,
        html,
        attachments: options.attachments,
      });

      this.logger.log(
        `Email sent to ${options.to} with subject "${options.subject}"`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${options.to}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async sendRaw(options: {
    to: string;
    subject: string;
    html: string;
    from?: string;
    attachments?: Array<{
      filename: string;
      content: Buffer | string;
      contentType?: string;
    }>;
  }): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: options.from ?? this.defaultFrom,
        to: options.to,
        subject: options.subject,
        html: options.html,
        attachments: options.attachments,
      });

      this.logger.log(
        `Raw email sent to ${options.to} with subject "${options.subject}"`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send raw email to ${options.to}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
