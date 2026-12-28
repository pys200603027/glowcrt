namespace RetroCrt {
  export type MessageCode = keyof typeof messages;
  export type Language = "bilingual" | "zh-CN" | "zh-TW" | "en";
  type Value = string | number;
  export interface Message {
    code: MessageCode;
    values: Value[];
  }

  export function msg(code: MessageCode, ...values: Value[]): Message {
    return { code, values };
  }

  // Messages may arrive via Chrome messaging or earlier IndexedDB records.
  export function isMessage(input: unknown): input is Message {
    if (!input || typeof input !== "object") return false;
    const { code, values } = input as Partial<Message>;
    return (
      typeof code === "string" &&
      Object.hasOwn(messages, code) &&
      Array.isArray(values) &&
      values.length === (messages[code as MessageCode][0].match(/\{\d+\}/g)?.length ?? 0) &&
      values.every((v) => typeof v === "string" || Number.isFinite(v))
    );
  }

  export function formatMessage(message: Message, locale: Language): string {
    const template = messages[message.code][locale === "en" ? 1 : locale === "zh-TW" ? 2 : 0];
    return template.replace(/\{(\d+)\}/g, (_, index) => String(message.values[Number(index)] ?? ""));
  }

  // Logs and worker errors are deterministic regardless of the selected UI language.
  export class AppError extends Error {
    readonly diagnostic: Message;
    constructor(code: MessageCode, ...values: Value[]) {
      const diagnostic = msg(code, ...values);
      super(formatMessage(diagnostic, "en"));
      this.name = "AppError";
      this.diagnostic = diagnostic;
    }
  }

  export function diagnosticOf(error: unknown): Message {
    return error instanceof AppError
      ? error.diagnostic
      : msg("raw", error instanceof Error ? error.message : String(error));
  }

  export function limitDiagnostic(message: Message): Message {
    return msg(
      message.code,
      ...message.values.map((value) => (typeof value === "string" ? value.slice(0, 600) : value)),
    );
  }
}
