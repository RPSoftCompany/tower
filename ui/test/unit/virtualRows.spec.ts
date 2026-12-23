import { expect, test } from '@playwright/test';
import {
	rowAt,
	rowOffsets,
	rowsBetween,
	stickyInset,
} from '../../src/components/treegrid/virtualRows';

const offsets = rowOffsets([36, 100, 36, 50], (height) => height);

test('adds up rows of different heights', () => {
	expect([...offsets]).toEqual([0, 36, 136, 172, 222]);
	expect([...rowOffsets([], () => 1)]).toEqual([0]);
});

test('finds the row at a position, and the nearest one outside', () => {
	for (const [position, row] of [
		[-10, 0],
		[0, 0],
		[35.9, 0],
		[36, 1],
		[135, 1],
		[136, 2],
		[221, 3],
		[5000, 3],
	] as const) {
		expect(rowAt(offsets, position)).toBe(row);
	}
});

test('takes every row that is in part between two positions', () => {
	expect(rowsBetween(offsets, 40, 140)).toEqual({ from: 1, to: 3 });
	expect(rowsBetween(offsets, -500, 5000)).toEqual({ from: 0, to: 4 });
	expect(rowsBetween(new Float64Array(1), 0, 500)).toEqual({ from: 0, to: 0 });
});

test('holds the rendered rows in view only when they fill it', () => {
	expect(stickyInset(500, 1200)).toBe(-700);
	expect(stickyInset(500, 200)).toBe(0);
});
