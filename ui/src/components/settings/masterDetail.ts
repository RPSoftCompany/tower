import { InjectionKey } from 'vue';

/**
 * What a list and detail page shares with its list items and its question
 * about unsaved changes
 */
export interface MasterDetail {
	// The entity shown has unsaved changes
	dirty: () => boolean;
	// After Keep editing: the entity with the changes is shown again
	keep: () => void;
}

export const MASTER_DETAIL: InjectionKey<MasterDetail> = Symbol('masterDetail');

// Side by side from this width of the page content, below it in turns
export const SIDE_BY_SIDE = 56 * 16;

/** The entity of an address (?item=), if any */
export const itemOf = (value: unknown): string | null =>
	typeof value === 'string' && value ? value : null;
