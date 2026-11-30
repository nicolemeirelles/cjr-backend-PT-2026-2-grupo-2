import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PasswordResetMailService {
  constructor(private readonly config: ConfigService) {}

  settings() {
    const provider = this.config.get<string>('MAIL_PROVIDER') ?? 'resend';
    const apiKey = this.config.get<string>(provider === 'brevo' ? 'BREVO_API_KEY' : 'RESEND_API_KEY');
    const from = this.config.get<string>('MAIL_FROM');
    const frontend = this.config.get<string>('FRONTEND_URL');
    try {
      const url = new URL(frontend ?? '');
      if (!['resend', 'brevo'].includes(provider) || !apiKey || !from || !['http:', 'https:'].includes(url.protocol) ||
        url.username || url.password ||
        (this.config.get<string>('NODE_ENV') === 'production' && url.protocol !== 'https:')) {
        throw new Error();
      }
      const sender = from.match(/^(?:([^<>]+)\s*<)?([^<>\s]+@[^<>\s]+\.[^<>\s]+)>?$/);
      if (!sender) throw new Error();
      return { provider, apiKey, from, origin: url.origin, sender: { name: sender[1]?.trim() || 'Stock.io', email: sender[2] } };
    } catch {
      throw new ServiceUnavailableException('A recuperação de senha está indisponível. Tente novamente mais tarde.');
    }
  }

  async send(email: string, token: string) {
    const { provider, apiKey, from, origin, sender } = this.settings();
    const link = new URL('/redefinir-senha', origin);
    link.hash = new URLSearchParams({ token }).toString();
    const subject = 'Redefina sua senha no Stock.io';
    const text = `Recebemos uma solicitação para redefinir sua senha no Stock.io.\n\nAcesse o link abaixo para escolher uma nova senha:\n${link.toString()}\n\nO link é válido por 15 minutos e pode ser usado uma única vez. Se você não fez esta solicitação, ignore este e-mail. Sua senha continuará a mesma.`;
    try {
      const endpoint = provider === 'brevo' ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails';
      const authorization: Record<string, string> = provider === 'brevo' ? { 'api-key': apiKey } : { Authorization: `Bearer ${apiKey}` };
      const payload = provider === 'brevo'
        ? { sender, to: [{ email }], subject, textContent: text }
        : { from, to: [email], subject, text };
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { ...authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error();
    } catch {
      throw new ServiceUnavailableException('Não foi possível enviar o e-mail de recuperação. Tente novamente mais tarde.');
    }
  }
}
