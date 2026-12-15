import { Liquid } from 'liquidjs';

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
