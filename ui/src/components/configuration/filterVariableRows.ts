import {
	ConfigurationVariableType,
	valueAsString,
} from '../constantVariables/constantVariable';

/** Ordinary filtering can match a password's name or type, never its value. */
export function filterVariableRows<
	Row extends {
		name: string;
		type: ConfigurationVariableType;
		value?: unknown;
	},
>(rows: Row[], filter: string | null): Row[] {
	if (!filter) {
		return rows;
	}
	const query = filter.toLocaleLowerCase('en-US');
	return rows.filter((row) => {
		if (
			row.name.toLocaleLowerCase('en-US').includes(query) ||
			row.type === query
		) {
			return true;
		}
		return (
			row.type !== ConfigurationVariableType.PASSWORD &&
			valueAsString(row.value).toLocaleLowerCase('en-US').includes(query)
		);
	});
}
