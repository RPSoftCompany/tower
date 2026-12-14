/*
 * Copyright RPSoft 2019,2023. All Rights Reserved.
 * This file is part of RPSoft Tower.
 *
 * Tower is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * Tower is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
 */

/**
 * Changes to an ordered list, compared with the saved order by identity
 */

/**
 * Keys of the items that were moved on purpose: the saved items that are not
 * part of the longest run still in their saved relative order. Items that only
 * shifted because others were added, removed or moved are not included.
 * When several answers are possible, the items the user moved are preferred.
 */
export const movedKeys = (
	saved: Array<string>,
	current: Array<string>,
	touched: Set<string> = new Set(),
): Set<string> => {
	const positions = current
		.filter((key) => saved.includes(key))
		.map((key) => ({ key, at: saved.indexOf(key) }));

	// Longest increasing subsequence of saved positions, O(n²): lists are short
	const at = positions.map((el) => el.at);
	// Keeping an item the user moved in place counts slightly less
	const weight: Array<number> = positions.map((el) =>
		touched.has(el.key) ? 1 : 1.001,
	);
	const length = [...weight];
	const previous = at.map(() => -1);
	at.forEach((current, i) => {
		for (let j = 0; j < i; j++) {
			const candidate = (length[j] ?? 0) + (weight[i] ?? 1);
			if ((at[j] ?? 0) < current && candidate > (length[i] ?? 0)) {
				length[i] = candidate;
				previous[i] = j;
			}
		}
	});

	let end = length.indexOf(Math.max(0, ...length));
	const kept = new Set<string>();
	while (end >= 0) {
		kept.add(positions[end]?.key ?? '');
		end = previous[end] ?? -1;
	}

	return new Set(positions.map((el) => el.key).filter((key) => !kept.has(key)));
};

/**
 * Moves an item to another position
 */
export const moveItem = <T>(list: Array<T>, from: number, to: number) => {
	const result = [...list];
	const [item] = result.splice(from, 1);
	result.splice(to, 0, item as T);
	return result;
};
