import {
  BadGatewayException,
  Injectable,
  Logger,
  NotImplementedException,
} from '@nestjs/common';
import OpenAI, { APIError } from 'openai';
import type { ResponseInputItem } from 'openai/resources/responses/responses.js';
import type { AiToolDefinition } from './ai-tool.registry.js';

export type AiToolCallExecutor = (
  name: string,
  argumentsJson: string,
) => Promise<unknown>;

@Injectable()
export class OpenAiProvider {
  private readonly logger = new Logger(OpenAiProvider.name);
  private readonly client: OpenAI | null;
  private readonly model: string;
  private readonly isStateless: boolean;

  constructor() {
    const provider = process.env.AI_PROVIDER ?? 'openai';
    let apiKey: string | undefined;
    let baseURL: string | undefined;

    if (provider === 'groq') {
      apiKey = process.env.GROQ_API_KEY;
      baseURL = 'https://api.groq.com/openai/v1';
      this.model = process.env.GROQ_MODEL ?? 'openai/gpt-oss-20b';
      this.isStateless = true;
    } else if (provider === 'openai') {
      apiKey = process.env.OPENAI_API_KEY;
      this.model = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
      this.isStateless = false;
    } else {
      throw new Error(`Unsupported AI_PROVIDER: ${provider}`);
    }

    this.client = apiKey ? new OpenAI({ apiKey, baseURL }) : null;
  }

  async chat(
    userId: string,
    message: string,
    tools: AiToolDefinition[] = [],
    executeTool?: AiToolCallExecutor,
  ): Promise<{ reply: string }> {
    if (!this.client) {
      throw new NotImplementedException('AI provider is not configured');
    }

    try {
      const providerTools = tools.map((tool) => ({
        type: 'function' as const,
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        strict: false,
      }));
      const statelessInput: ResponseInputItem[] = [
        { role: 'user', content: message },
      ];
      let response = await this.client.responses.create(
        {
          model: this.model,
          instructions:
            'You are Kairos, a concise personal task assistant. Be helpful and do not claim to access tasks or perform actions unless a tool result is provided.',
          input: message,
          ...(this.isStateless ? {} : { metadata: { userId } }),
          tools: providerTools,
        },
        { timeout: 30000 },
      );

      for (let turn = 0; turn < 4; turn += 1) {
        const functionCalls = (response.output ?? []).filter(
          (item) => item.type === 'function_call',
        );
        if (functionCalls.length === 0) {
          break;
        }
        if (!executeTool) {
          throw new BadGatewayException(
            'AI provider requested an unavailable tool',
          );
        }

        const outputs = [];
        for (const call of functionCalls) {
          try {
            const result = await executeTool(call.name, call.arguments);
            outputs.push({
              type: 'function_call_output' as const,
              call_id: call.call_id,
              output: JSON.stringify(result),
            });
          } catch (error) {
            outputs.push({
              type: 'function_call_output' as const,
              call_id: call.call_id,
              output: JSON.stringify({
                error:
                  error instanceof Error
                    ? error.message
                    : 'Tool execution failed',
              }),
            });
          }
        }

        if (this.isStateless) {
          statelessInput.push(
            ...functionCalls.map((call) => ({
              type: 'function_call' as const,
              call_id: call.call_id,
              name: call.name,
              arguments: call.arguments,
            })),
            ...outputs,
          );
        }

        response = await this.client.responses.create(
          {
            model: this.model,
            instructions:
              'You are Kairos. Use tool results only for the authenticated user and answer concisely.',
            ...(this.isStateless
              ? {}
              : { previous_response_id: response.id }),
            input: this.isStateless ? statelessInput : outputs,
            ...(this.isStateless ? {} : { metadata: { userId } }),
            tools: providerTools,
          },
          { timeout: 30000 },
        );
      }

      const remainingFunctionCalls = (response.output ?? []).filter(
        (item) => item.type === 'function_call',
      );
      if (remainingFunctionCalls.length > 0) {
        throw new BadGatewayException(
          'AI provider tool execution limit reached',
        );
      }

      const reply = response.output_text?.trim();
      if (!reply) {
        throw new BadGatewayException('AI provider returned an empty response');
      }
      return { reply };
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }
      this.logger.error('AI provider request failed', {
        event: 'ai_provider_request_failed',
        ...(error instanceof APIError
          ? {
              errorName: error.constructor.name,
              httpStatus: error.status,
              providerCode: error.code,
              providerType: error.type,
              requestId: error.requestID,
            }
          : {
              errorName:
                error instanceof Error ? error.name : 'UnknownError',
            }),
      });
      throw new BadGatewayException('AI provider request failed');
    }
  }
}
