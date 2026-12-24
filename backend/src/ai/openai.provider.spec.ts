import {
  BadGatewayException,
  Logger,
  NotImplementedException,
} from '@nestjs/common';
import { APIError } from 'openai';
import { OpenAiProvider } from './openai.provider.js';

describe('OpenAiProvider', () => {
  beforeEach(() => {
    delete process.env.AI_PROVIDER;
    delete process.env.GROQ_API_KEY;
    delete process.env.GROQ_MODEL;
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_MODEL;
  });

  it('reports that no API key is configured', async () => {
    process.env.AI_PROVIDER = 'groq';
    const provider = new OpenAiProvider();

    await expect(
      provider.chat('user_123', [{ role: 'user', content: 'Organize my tasks' }]),
    ).rejects.toBeInstanceOf(NotImplementedException);
  });

  it('maps provider failures to BadGatewayException', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    const provider = new OpenAiProvider();
    Object.defineProperty(provider, 'client', {
      configurable: true,
      value: {
        responses: {
          create: vi.fn().mockRejectedValue(new Error('network failure')),
        },
      },
    });

    await expect(
      provider.chat('user_123', [{ role: 'user', content: 'Organize my tasks' }]),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('logs safe metadata for provider API errors', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    const provider = new OpenAiProvider();
    const apiError = new APIError(
      401,
      {},
      'Invalid API key: secret-value',
      undefined,
    );
    Object.defineProperty(provider, 'client', {
      configurable: true,
      value: {
        responses: {
          create: vi.fn().mockRejectedValue(apiError),
        },
      },
    });
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(
      provider.chat('user_123', [{ role: 'user', content: 'Organize my tasks' }]),
    ).rejects.toBeInstanceOf(BadGatewayException);

    expect(logError).toHaveBeenCalledWith('AI provider request failed', {
      event: 'ai_provider_request_failed',
      errorName: 'APIError',
      httpStatus: 401,
      providerCode: undefined,
      providerType: undefined,
      requestId: undefined,
    });
    expect(JSON.stringify(logError.mock.calls)).not.toContain('secret-value');
    logError.mockRestore();
  });

  it('returns trimmed provider text', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    const provider = new OpenAiProvider();
    Object.defineProperty(provider, 'client', {
      configurable: true,
      value: {
        responses: {
          create: vi.fn().mockResolvedValue({
            output: [],
            output_text: '  Hello  ',
          }),
        },
      },
    });

    await expect(
      provider.chat('user_123', [{ role: 'user', content: 'Hello' }]),
    ).resolves.toEqual({ reply: 'Hello' });
  });

  it('uses natural Burmese translation guidance and prior supplied text', async () => {
    process.env.AI_PROVIDER = 'groq';
    process.env.GROQ_API_KEY = 'test-key';
    const provider = new OpenAiProvider();
    const create = vi.fn().mockResolvedValue({
      output: [],
      output_text: 'မနက်ဖြန် ပြန်ပြောပါမယ်။',
    });
    Object.defineProperty(provider, 'client', {
      configurable: true,
      value: { responses: { create } },
    });

    await expect(
      provider.chat('user_123', [
        { role: 'user', content: 'I’ll get back to you tomorrow.' },
        { role: 'assistant', content: 'What language should I use?' },
        { role: 'user', content: 'Translate that into natural Burmese.' },
      ]),
    ).resolves.toEqual({ reply: 'မနက်ဖြန် ပြန်ပြောပါမယ်။' });

    expect(create.mock.calls[0][0]).toMatchObject({
      input: [
        { role: 'user', content: 'I’ll get back to you tomorrow.' },
        { role: 'assistant', content: 'What language should I use?' },
        { role: 'user', content: 'Translate that into natural Burmese.' },
      ],
      instructions: expect.stringContaining(
        'idiomatic, natural Burmese phrasing',
      ),
    });
    expect(create.mock.calls[0][0].instructions).toContain(
      'Preserve the source meaning, names, numbers, dates, formatting, and tone.',
    );
    expect(create.mock.calls[0][0].instructions).toContain(
      'natural, formal, or literal',
    );
  });

  it('replays tool-call history for Groq stateless responses', async () => {
    process.env.AI_PROVIDER = 'groq';
    process.env.GROQ_API_KEY = 'test-key';
    const provider = new OpenAiProvider();
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        id: 'response_123',
        output: [
          {
            type: 'function_call',
            name: 'get_tasks',
            arguments: JSON.stringify({ page: 1 }),
            call_id: 'call_123',
          },
        ],
      })
      .mockResolvedValueOnce({
        id: 'response_124',
        output: [],
        output_text: 'You have no tasks.',
      });
    Object.defineProperty(provider, 'client', {
      configurable: true,
      value: { responses: { create } },
    });
    const toolResult = { data: [], meta: {} };

    await expect(
      provider.chat(
        'user_123',
        [
          { role: 'user', content: 'I need help with my schedule.' },
          { role: 'assistant', content: 'I can check your tasks.' },
          { role: 'user', content: 'Show my tasks' },
        ],
        [
          {
            name: 'get_tasks',
            description: 'Retrieve tasks',
            parameters: {
              type: 'object',
              properties: {},
              additionalProperties: false,
            },
          },
        ],
        vi.fn().mockResolvedValue(toolResult),
      ),
    ).resolves.toEqual({ reply: 'You have no tasks.' });

    const secondRequest = create.mock.calls[1][0];
    expect(secondRequest).toMatchObject({
      model: 'openai/gpt-oss-20b',
      input: [
        { role: 'user', content: 'I need help with my schedule.' },
        { role: 'assistant', content: 'I can check your tasks.' },
        { role: 'user', content: 'Show my tasks' },
        {
          type: 'function_call',
          name: 'get_tasks',
          arguments: JSON.stringify({ page: 1 }),
          call_id: 'call_123',
        },
        {
          type: 'function_call_output',
          call_id: 'call_123',
          output: JSON.stringify(toolResult),
        },
      ],
    });
    expect(secondRequest).not.toHaveProperty('previous_response_id');
  });

  it('executes a function call and submits its output for a final reply', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    const provider = new OpenAiProvider();
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        id: 'response_123',
        output: [
          {
            type: 'function_call',
            name: 'get_tasks',
            arguments: JSON.stringify({ page: 1, limit: 20 }),
            call_id: 'call_123',
          },
        ],
      })
      .mockResolvedValueOnce({
        id: 'response_124',
        output: [],
        output_text: 'You have no tasks.',
      });
    Object.defineProperty(provider, 'client', {
      configurable: true,
      value: { responses: { create } },
    });
    const executeTool = vi.fn().mockResolvedValue({ data: [], meta: {} });

    await expect(
      provider.chat(
        'user_123',
        [{ role: 'user', content: 'Show my tasks' }],
        [
          {
            name: 'get_tasks',
            description: 'Retrieve tasks',
            parameters: {
              type: 'object',
              properties: {},
              additionalProperties: false,
            },
          },
        ],
        executeTool,
      ),
    ).resolves.toEqual({ reply: 'You have no tasks.' });
    expect(executeTool).toHaveBeenCalledWith(
      'get_tasks',
      JSON.stringify({ page: 1, limit: 20 }),
    );
  });

  it('rejects a response that keeps requesting tools beyond the turn limit', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    const provider = new OpenAiProvider();
    const create = vi.fn().mockResolvedValue({
      id: 'response_loop',
      output: [
        {
          type: 'function_call',
          name: 'get_tasks',
          arguments: '{}',
          call_id: 'call_loop',
        },
      ],
    });
    Object.defineProperty(provider, 'client', {
      configurable: true,
      value: { responses: { create } },
    });

    await expect(
      provider.chat(
        'user_123',
        [{ role: 'user', content: 'Keep listing tasks' }],
        [
          {
            name: 'get_tasks',
            description: 'Retrieve tasks',
            parameters: {
              type: 'object',
              properties: {},
              additionalProperties: false,
            },
          },
        ],
        vi.fn().mockResolvedValue({ data: [], meta: {} }),
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
