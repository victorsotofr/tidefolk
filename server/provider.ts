import { createMistral } from '@ai-sdk/mistral';
export function chatModel() {
  if (!process.env.MISTRAL_API_KEY)
    throw Error('Set MISTRAL_API_KEY on the server to enable chat.');
  return createMistral({
    apiKey: process.env.MISTRAL_API_KEY,
    baseURL:
      process.env.TIDEFOLK_TEST_PROVIDER === '1' && !process.env.VERCEL
        ? 'http://127.0.0.1:5179/test-mistral'
        : undefined,
  })(process.env.MISTRAL_MODEL || 'mistral-large-latest');
}
