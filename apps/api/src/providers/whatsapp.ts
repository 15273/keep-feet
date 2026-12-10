import { env } from "../config.js";

export type WhatsAppProvider = {
  sendTemplate(opts: {
    toPhone: string;
    templateName: string;
    vars?: Record<string, string>;
  }): Promise<{ ok: boolean; url?: string; provider: string }>;
};

/** Dev/MVP: builds wa.me deep links; does not call Business API. */
export class DevWaMeProvider implements WhatsAppProvider {
  async sendTemplate(opts: {
    toPhone: string;
    templateName: string;
    vars?: Record<string, string>;
  }) {
    const digits = String(opts.toPhone).replace(/\D/g, "").replace(/^0/, "972");
    const text = opts.vars?.text ?? opts.templateName;
    const url = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
    return { ok: true, url, provider: "wa.me" };
  }
}

export class NoopWhatsAppBusinessProvider implements WhatsAppProvider {
  async sendTemplate() {
    return { ok: false, provider: "whatsapp-business-disabled" };
  }
}

export function getWhatsAppProvider(): WhatsAppProvider {
  if (env.features.whatsappBusiness) {
    // Real adapter lands when owner supplies Meta credentials — see docs/integrations-owner.md
    return new NoopWhatsAppBusinessProvider();
  }
  return new DevWaMeProvider();
}
