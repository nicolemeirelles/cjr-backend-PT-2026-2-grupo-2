import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordResetMailService } from './password-reset-mail.service';

describe('PasswordResetMailService', () => {
  let settings: Record<string, string>;
  let service: PasswordResetMailService;

  beforeEach(() => {
    settings = { RESEND_API_KEY: 'test-key', MAIL_FROM: 'Stock.io <contato@example.com>', FRONTEND_URL: 'https://stock.example.com' };
    service = new PasswordResetMailService({ get: (key: string) => settings[key] } as ConfigService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('envia o link com token no fragmento e origem configurada no servidor', async () => {
    const send = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    await service.send('teste@example.com', 'a'.repeat(64));
    expect(send).toHaveBeenCalledWith('https://api.resend.com/emails', expect.any(Object));
    const body = JSON.parse(send.mock.calls[0][1]?.body as string);
    expect(body.to).toEqual(['teste@example.com']);
    expect(body.text).toContain(`https://stock.example.com/redefinir-senha#token=${'a'.repeat(64)}`);
    expect(body.text).toContain('15 minutos');
  });

  it('recusa configuração ausente e HTTP em produção', () => {
    settings.RESEND_API_KEY = '';
    expect(() => service.settings()).toThrow(ServiceUnavailableException);
    settings.RESEND_API_KEY = 'test-key';
    settings.NODE_ENV = 'production';
    settings.FRONTEND_URL = 'http://stock.example.com';
    expect(() => service.settings()).toThrow(ServiceUnavailableException);
  });

  it('trata rejeição do provedor sem expor a resposta ou as credenciais', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('private provider error', { status: 403 }));
    await expect(service.send('teste@example.com', 'a'.repeat(64))).rejects.toThrow('Não foi possível enviar o e-mail');
  });

  it('envia pela Brevo com remetente verificado e chave própria do provedor', async () => {
    settings.MAIL_PROVIDER = 'brevo';
    settings.BREVO_API_KEY = 'brevo-test-key';
    settings.RESEND_API_KEY = '';
    settings.MAIL_FROM = 'Stock.io <grupo@gmail.com>';
    const send = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    await service.send('pessoa@example.com', 'a'.repeat(64));
    expect(send).toHaveBeenCalledWith('https://api.brevo.com/v3/smtp/email', expect.objectContaining({
      headers: { 'api-key': 'brevo-test-key', 'Content-Type': 'application/json' },
    }));
    const body = JSON.parse(send.mock.calls[0][1]?.body as string);
    expect(body.sender).toEqual({ name: 'Stock.io', email: 'grupo@gmail.com' });
    expect(body.to).toEqual([{ email: 'pessoa@example.com' }]);
    expect(body.textContent).toContain(`https://stock.example.com/redefinir-senha#token=${'a'.repeat(64)}`);
    expect(body.textContent).toContain('15 minutos');
  });

  it('recusa provedor desconhecido, chave ausente e remetente inválido', () => {
    settings.MAIL_PROVIDER = 'desconhecido';
    expect(() => service.settings()).toThrow(ServiceUnavailableException);
    settings.MAIL_PROVIDER = 'brevo';
    expect(() => service.settings()).toThrow(ServiceUnavailableException);
    settings.BREVO_API_KEY = 'test-key';
    settings.MAIL_FROM = 'remetente inválido';
    expect(() => service.settings()).toThrow(ServiceUnavailableException);
  });

  it('trata rejeição da Brevo sem expor a chave nem respostas do provedor', async () => {
    settings.MAIL_PROVIDER = 'brevo';
    settings.BREVO_API_KEY = 'brevo-test-key';
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('private provider error', { status: 401 }));
    await expect(service.send('teste@example.com', 'a'.repeat(64))).rejects.toThrow('Não foi possível enviar o e-mail');
  });
});
