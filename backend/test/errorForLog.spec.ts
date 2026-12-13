import { BadRequestException } from '@nestjs/common';
import { errorForLog, messageForLog } from '../src/helpers/errorForLog';

describe('errorForLog', () => {
  it('shows class, code and the message without credentials', () => {
    const e: any = new Error(
      'connect to https://admin:hunter2@vault.example failed, token=abc123',
    );
    e.code = 'ECONNREFUSED';
    const text = errorForLog(e);
    expect(text).toMatch(/^Error \[ECONNREFUSED\]: connect to https:\/\//);
    expect(text).not.toMatch(/hunter2|abc123/);
    // The stack, without its message line
    expect(text.split('\n')[1]).toMatch(/^\s+at /);
    expect(text.split('\n').slice(1).join('\n')).not.toContain('connect to');
  });

  it('shows answers to requests without a stack', () => {
    expect(errorForLog(new BadRequestException('Name is required'))).toBe(
      'BadRequestException: Name is required',
    );
  });

  it('never shows objects that are not errors', () => {
    expect(
      errorForLog({ config: { headers: { Authorization: 'Basic x' } } }),
    ).toBe('Error (object): not shown');
    expect(errorForLog('password=s3cret')).not.toContain('s3cret');
    expect(errorForLog(undefined)).toBe('Error (undefined): not shown');
  });

  it('gives only the message, without credentials', () => {
    expect(messageForLog(new Error('Bearer eyJabc.def.ghi rejected'))).toBe(
      'Bearer [REDACTED] rejected',
    );
  });
});
