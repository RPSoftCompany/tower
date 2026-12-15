import { InternalServerErrorException } from '@nestjs/common';
import { templateProblem } from '../src/helpers/templates';
import { V1Service } from '../src/modules/v1/v1.service';

// The template of a new endpoint (ui/src/pages/settings/types/endpoints.ts)
const DEFAULT_TEMPLATE =
  '{\n' +
  '\t{%- for var in variables -%}\n' +
  '\t{% case var.type -%}\n' +
  '\t{% when "string", "password" %}\n' +
  '\t"{{ var.name }}":"{{ var.value }}"{%- if forloop.last != true -%},{%- endif -%}\n' +
  '\t{% when "number", "boolean" %}\n' +
  '\t"{{ var.name }}":{{ var.value }}{%- if forloop.last != true -%},{%- endif -%}\n' +
  '\t{% when "list" %}\n' +
  '\t"{{ var.name }}":[{% for listVar in var.value -%}"{{ listVar }}"{%- if forloop.last != true -%},{% else %}]{%- endif -%}{%- endfor -%}{%- if forloop.last != true -%},{%- endif -%}\n' +
  '\t{% else %}\n' +
  '\t"{{ var.name }}":"{{ var.value }}"{%- if forloop.last != true -%},{%- endif -%}\n' +
  '\t{% endcase -%}\n' +
  '\t{%- endfor %}\n' +
  '}';

const AWKWARD = 'quote " backslash \\ line\nbreak\ttab';

describe('Rendering templates', () => {
  const v1: V1Service = Object.create(V1Service.prototype);

  const configuration = () => ({
    variables: [
      { name: 'string', type: 'string', value: AWKWARD },
      { name: 'password', type: 'password', value: AWKWARD },
      { name: 'text', type: 'text', value: AWKWARD },
      { name: 'vault', type: 'Vault', value: AWKWARD },
      { name: 'aws', type: 'AWS SM', value: AWKWARD },
      { name: 'azure', type: 'AZURE keyVault', value: AWKWARD },
      { name: 'list', type: 'list', value: [AWKWARD, 'plain'] },
      { name: 'number', type: 'number', value: 42 },
      { name: 'boolean', type: 'boolean', value: true },
    ],
  });

  it('gives valid JSON with the default template, whatever the values', async () => {
    const rendered = await v1.renderTemplate(
      DEFAULT_TEMPLATE,
      'application/json',
      configuration(),
    );

    expect(JSON.parse(rendered)).toEqual({
      string: AWKWARD,
      password: AWKWARD,
      text: AWKWARD,
      vault: AWKWARD,
      aws: AWKWARD,
      azure: AWKWARD,
      list: [AWKWARD, 'plain'],
      number: 42,
      boolean: true,
    });
  });

  it('leaves values without special characters as they are', async () => {
    const rendered = await v1.renderTemplate(
      '{{ variables[0].value }}',
      'application/json',
      { variables: [{ name: 'a', type: 'text', value: 'plain-value_1.0' }] },
    );

    expect(rendered).toBe('plain-value_1.0');
  });

  it('does not escape for other types of answer', async () => {
    for (const contentType of ['text/plain', 'text/xml']) {
      const rendered = await v1.renderTemplate(
        '{% for var in variables %}{{ var.value }}|{% endfor %}',
        contentType,
        configuration(),
      );

      expect(rendered.split('|')[0]).toBe(AWKWARD);
      expect(rendered.split('|')[2]).toBe(AWKWARD);
    }
  });

  it('does not change the configuration given', async () => {
    const given = configuration();
    await v1.renderTemplate(DEFAULT_TEMPLATE, 'application/json', given);

    expect(given).toEqual(configuration());
  });
});

describe('Templates that cannot be used', () => {
  const v1: V1Service = Object.create(V1Service.prototype);

  it.each([
    ['{{ a ', /^output "{{ a " not closed, line:1, col:1$/],
    ['{% for x in y %}', /^tag {% for x in y %} not closed/],
    ['{% if %}', /^invalid value expression/],
  ])('says why %s cannot be parsed', (template, reason) => {
    expect(templateProblem(template)).toMatch(reason);
  });

  it.each(['', 'plain', '{{ a | unknown_filter }}', DEFAULT_TEMPLATE])(
    'accepts %s',
    (template) => {
      expect(templateProblem(template)).toBeUndefined();
    },
  );

  it('refuses what is not text', () => {
    expect(templateProblem(undefined)).toBe('The template must be text');
  });

  it('answers 500 with the reason when a saved template cannot be rendered', async () => {
    const error = await v1
      .renderConfiguration({ variables: [] } as any, {
        template: '{% for x in y %}',
        returnType: 'json',
      })
      .catch((e) => e);

    expect(error).toBeInstanceOf(InternalServerErrorException);
    expect(error.message).toMatch(
      /^The template of the endpoint cannot be rendered: tag {% for x in y %} not closed/,
    );
  });
});
