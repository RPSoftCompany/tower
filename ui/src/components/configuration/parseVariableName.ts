/**
 * Splits a variable name into labels that join back to the original name.
 * Omit the separator when there is no effective separator.
 */
export function parseVariableName(name: string, separator?: string): string[] {
	if (separator === undefined) {
		return [name];
	}
	if (separator === '') {
		throw new RangeError('Variable name separator must not be empty');
	}

	// Start looking for a split after the leading run, leaving it in the first label.
	let searchFrom = 0;
	while (name.startsWith(separator, searchFrom)) {
		searchFrom += separator.length;
	}

	const labels: string[] = [];
	let labelStart = 0;
	for (
		let boundary = name.indexOf(separator, searchFrom);
		boundary !== -1;
		boundary = name.indexOf(separator, boundary + separator.length)
	) {
		labels.push(name.slice(labelStart, boundary));
		// The matched separator is the prefix of the next label.
		labelStart = boundary;
	}
	labels.push(name.slice(labelStart));
	return labels;
}
