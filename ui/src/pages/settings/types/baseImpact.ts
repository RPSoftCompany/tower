/**
 * What adding or deleting base models does to connections already saved, as
 * the backend matches their definitions. Only effects that follow from the
 * saved data are listed.
 */

type Item = Record<string, unknown>;

interface Connection {
	system: string;
	items?: Array<Item>;
	tokens?: Array<{ base?: string }>;
}

const plural = (count: number, one: string, many: string) =>
	`${count} ${count === 1 ? one : many}`;

const itemsOf = (connections: Array<Connection>, system: string) =>
	connections
		.filter((el) => el.system === system)
		.flatMap((el) => el.items ?? []);

// A value, or an empty value only (missing): not any value (null)
const limitedBy = (item: Item, base: string) => item[base] !== null;

/**
 * What deleting base models does to connections. Adding one changes nothing:
 * definitions have no value for it, which matches the configurations that
 * exist, as they have none either.
 */
export const baseImpact = (
	connections: Array<Connection>,
	removed: Array<string>,
): Array<string> => {
	const result: Array<string> = [];
	const kubernetes = itemsOf(connections, 'KubernetesConnection');
	const scp = itemsOf(connections, 'SCP');
	const retrieval = [
		...itemsOf(connections, 'AWSConnection'),
		...itemsOf(connections, 'AzureConnection'),
	];

	for (const base of removed) {
		// Only bases that exist are matched: a value of another one is ignored
		const restricted = [...kubernetes, ...scp, ...retrieval].filter((el) =>
			limitedBy(el, base),
		).length;
		if (restricted > 0) {
			result.push(
				`${plural(restricted, 'connection definition is', 'connection definitions are')} limited by ${base}, to a value or to Empty value only. The limit no longer applies: they match configurations whatever their former ${base}.`,
			);
		}

		const names = kubernetes.filter((el) =>
			`${el.__secretName__ ?? ''}`.includes(`{${base}}`),
		).length;
		if (names > 0) {
			result.push(
				`${plural(names, 'Kubernetes Secret name uses', 'Kubernetes Secret names use')} {${base}}: these deliveries will fail.`,
			);
		}

		const tokens = connections
			.filter((el) => el.system === 'Vault')
			.flatMap((el) => el.tokens ?? [])
			.filter((el) => el.base === base).length;
		if (tokens > 0) {
			result.push(
				`${plural(tokens, 'Vault token is', 'Vault tokens are')} assigned to values of ${base} and will no longer be used.`,
			);
		}
	}

	return result;
};
