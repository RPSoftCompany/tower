import { RouteLocationNormalized } from 'vue-router';

/** The same page, with only its entity (?item=) changed */
export const itemChangeOnly = (
	to: RouteLocationNormalized,
	from: RouteLocationNormalized,
) => {
	if (to.path !== from.path || to.hash !== from.hash) {
		return false;
	}
	const keys = new Set([...Object.keys(to.query), ...Object.keys(from.query)]);
	keys.delete('item');
	return [...keys].every(
		(key) => JSON.stringify(to.query[key]) === JSON.stringify(from.query[key]),
	);
};
