import { Liquid, Template } from 'liquidjs';
import { SafeError } from './safeError';

/**
 * Why a Liquid template cannot be parsed, such as
 * 'tag {% for x in y %} not closed, line:1, col:1', or undefined if it can.
 * Filters are not checked: unknown ones leave the value as it is.
 */
export const templateProblem = (template: unknown): string | undefined => {
  if (typeof template !== 'string') {
    return 'The template must be text';
  }

  try {
    new Liquid().parse(template);
    return undefined;
  } catch (e) {
    return `${(e as Error).message}`.split('\n')[0];
  }
};

/**
 * Renders a template. Its errors are SafeErrors: one of parsing has the reason
 * of Liquid, which knows only the template then; one of rendering has only the
 * place, because its reason can repeat values ('Failed to lookup "<value>"').
 */
export const renderLiquid = async (
  engine: Liquid,
  template: string,
  data: object,
): Promise<string> => {
  let parsed: Template[];
  try {
    parsed = engine.parse(template);
  } catch (e) {
    throw new SafeError(`${(e as Error)?.message}`.split('\n')[0]);
  }

  try {
    return await engine.render(parsed, data);
  } catch (e) {
    const position = (e as any)?.token?.getPosition?.();
    throw new SafeError(
      `a tag or filter failed${position ? `, line:${position[0]}, col:${position[1]}` : ''}`,
    );
  }
};
