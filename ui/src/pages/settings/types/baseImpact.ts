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

const hasValue = (item: Item, base: string) =>
	item[base] !== undefined && item[base] !== null;

export const baseImpact = (
	connections: Array<Connection>,
	added: Array<string>,
	removed: Array<string>,
): Array<string> => {
	const result: Array<string> = [];
	const kubernetes = itemsOf(connections, 'KubernetesConnection');
	const scp = itemsOf(connections, 'SCP');
	const retrieval = [
		...itemsOf(connections, 'AWSConnection'),
		...itemsOf(connections, 'AzureConnection'),
	];

	for (const base of added) {
		// A definition without a value for a base matches no configuration
		const definitions = kubernetes.filter((el) => !(base in el)).length;
		if (definitions > 0) {
			result.push(
				`${plural(definitions, 'Kubernetes Secret definition', 'Kubernetes Secret definitions')} will match no configuration until a value, or Any value, is chosen for ${base}.`,
			);
		}

		const uploads = scp.filter((el) => !(base in el)).length;
		if (uploads > 0) {
			result.push(
				`${plural(uploads, 'SCP upload', 'SCP uploads')} will match no configuration until a value, or No value, is chosen for ${base}.`,
			);
		}

		// Rules of secrets managers without a value match any value
		const rules = retrieval.filter((el) => !hasValue(el, base)).length;
		if (rules > 0) {
			result.push(
				`${plural(rules, 'Secrets Manager or Key Vault rule applies', 'Secrets Manager and Key Vault rules apply')} to any value of ${base}.`,
			);
		}
	}

	for (const base of removed) {
		// Only bases that exist are matched: a value of another one is ignored
		const restricted = [...kubernetes, ...scp, ...retrieval].filter((el) =>
			hasValue(el, base),
		).length;
		if (restricted > 0) {
			result.push(
				`${plural(restricted, 'connection definition is', 'connection definitions are')} limited to a value of ${base}. The limit no longer applies: they match configurations whatever their former ${base}.`,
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
