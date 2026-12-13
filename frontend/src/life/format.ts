export const time = (at: string) => new Date(at).toLocaleString();
export const verified = (f: FormData) => ({ ...Object.fromEntries(f), confirmed: true });
