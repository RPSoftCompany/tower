<!--
  - Copyright RPSoft 2019,2023. All Rights Reserved.
  - This file is part of RPSoft Tower.
  -
  - Tower is free software: you can redistribute it and/or modify
  - it under the terms of the GNU General Public License as published by
  - the Free Software Foundation; either version 3 of the License, or
  - (at your option) any later version.
  -
  - Tower is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU General Public License for more details.
  -
  - You should have received a copy of the GNU General Public License
  - along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
  -->

<template>
	<div>
		<q-dialog v-model="deleteDialog" persistent>
			<q-card class="tw:min-w-[30%]">
				<q-card-section>
					<div class="text-h6">Remove constant variable</div>
				</q-card-section>

				<q-card-section>
					Are you sure you want to remove
					<span class="tw:italic">{{ localName }}</span> constant variable?
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Remove"
						@click="removeVariable"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<div
			:class="{}"
			class="tower-row tower-variable-grid tw:w-full tw:gap-3 tw:items-center"
		>
			<div
				:class="{
					'tw:line-through': deleted,
					'tw:italic': deleted,
					'tw:text-muted': deleted,
				}"
				:role="cells ? 'rowheader' : undefined"
				class="tw:self-center fullWordWrap tower-mono tw:flex"
			>
				<div class="tw:min-w-0">
					<slot name="name">{{ localName }}</slot>
				</div>
			</div>
			<div
				v-if="!deleted"
				class="tower-row__controls tw:flex tw:self-center tw:items-center"
			>
				<!-- Type -->
				<div
					:role="cells ? 'gridcell' : undefined"
					class="tower-row__type tw:flex-none"
				>
					<type-select v-model="localType" :disable="disable" />
				</div>
				<!-- value -->
				<div
					:role="cells ? 'gridcell' : undefined"
					class="tower-row__value tw:relative tw:flex-1 tw:min-w-0 tw:mx-2"
				>
					<span
						v-if="(wasModified || isNew) && !deleted"
						class="tower-modified"
					>
						<span class="sr-only">Modified</span>
						<q-tooltip>Modified</q-tooltip>
					</span>
					<!-- String -->
					<template v-if="localType.value === ConfigurationVariableType.STRING">
						<q-input
							:aria-label="`Value of ${localName}`"
							v-model="localValue as string"
							:disable="disable"
							color="secondary"
							dense
						/>
					</template>
					<!-- Password -->
					<template
						v-if="localType.value === ConfigurationVariableType.PASSWORD"
					>
						<password-value
							v-model="localValue as string | undefined"
							:name="localName"
							:readonly="disable"
							:source="source"
							:value-state="valueState"
						/>
					</template>
					<!-- Number -->
					<template v-if="localType.value === ConfigurationVariableType.NUMBER">
						<q-input
							:aria-label="`Value of ${localName}`"
							v-model="localValue as number"
							:disable="disable"
							color="secondary"
							dense
							type="number"
						/>
					</template>
					<!-- Boolean -->
					<template
						v-if="localType.value === ConfigurationVariableType.BOOLEAN"
					>
						<q-btn-toggle
							class="tower-boolean"
							v-model="localValue"
							:disable="disable"
							:options="[
								{ label: 'True', value: true },
								{ label: 'False', value: false },
							]"
							toggle-text-color="primary"
							dense
							toggle-color="secondary"
							unelevated
						/>
					</template>
					<!-- Text -->
					<template v-if="localType.value === ConfigurationVariableType.TEXT">
						<q-input
							:aria-label="`Value of ${localName}`"
							v-model="localValue as string"
							:disable="disable"
							color="secondary"
							dense
							type="textarea"
						/>
					</template>
					<!-- List -->
					<template v-if="localType.value === ConfigurationVariableType.LIST">
						<q-select
							:aria-label="`Value of ${localName}`"
							v-model="localValue as Array<string>"
							:disable="disable"
							color="secondary"
							:class="{
								configurationVariableSelectModified:
									wasModified || isNew || deleted,
							}"
							dense
							hide-dropdown-icon
							input-debounce="0"
							multiple
							new-value-mode="add"
							use-chips
							use-input
						/>
					</template>
					<!-- Vault -->
					<template v-if="localType.value === ConfigurationVariableType.VAULT">
						<q-input
							:aria-label="`Value of ${localName}`"
							v-model="localValue as string"
							:disable="disable"
							color="secondary"
							dense
						/>
					</template>
					<!-- AWS -->
					<template v-if="localType.value === ConfigurationVariableType.AWS">
						<div class="tw:flex tw:gap-1">
							<q-input
								:aria-label="`Value of ${localName}`"
								v-model="localValue as string"
								class="tw:grow"
								:disable="disable"
								label="Secret name"
								:hide-bottom-space="true"
								color="secondary"
								dense
								input-debounce="300"
							/>
							<q-input
								v-model="localKey"
								class="tw:grow"
								:disable="disable"
								label="Key"
								:hide-bottom-space="true"
								color="secondary"
								dense
								input-debounce="300"
							/>
						</div>
					</template>
					<!-- Azure -->
					<template v-if="localType.value === ConfigurationVariableType.AZURE">
						<q-input
							:aria-label="`Value of ${localName}`"
							v-model="localValue as string"
							label="Secret Name"
							:disable="disable"
							color="secondary"
							dense
						/>
					</template>
				</div>
				<!-- Forced and Add if missing: switches in labelled columns -->
				<div :role="cells ? 'gridcell' : undefined" class="tower-row__flag">
					<span aria-hidden="true" class="tower-row__flag-label">Forced</span>
					<q-toggle
						v-model="localForced"
						:aria-label="`Forced: ${localName}`"
						:disable="disable"
						dense
					/>
				</div>
				<div :role="cells ? 'gridcell' : undefined" class="tower-row__flag">
					<span aria-hidden="true" class="tower-row__flag-label"
						>Add if missing</span
					>
					<q-toggle
						v-model="localAddIfAbsent"
						:aria-label="`Add if missing: ${localName}`"
						:disable="disable"
						dense
					/>
				</div>
				<!-- Actions keep the same width in every row -->
				<div :role="cells ? 'gridcell' : undefined" class="tower-row__actions">
					<!-- undo changes -->
					<q-btn
						v-if="canRevert"
						aria-label="Undo changes"
						flat
						icon="sym_o_undo"
						padding="xs"
						@click="revert"
					>
						<q-tooltip :delay="500">Undo changes</q-tooltip>
					</q-btn>
					<actions-button :target="actionTarget" />
				</div>
			</div>
			<div
				v-else
				:aria-colspan="cells ? 5 : undefined"
				:role="cells ? 'gridcell' : undefined"
				class="tw:flex tw:items-center tw:gap-2 tw:self-center tw:text-muted tw:pl-2.5"
			>
				<span class="tw:flex-1">Removed, will be deleted when you save</span>
				<q-btn
					v-if="canRevert"
					aria-label="Recreate variable"
					class="tower-btn-secondary"
					flat
					icon="sym_o_undo"
					label="Keep it"
					@click="revert"
				/>
				<actions-button :target="actionTarget" />
			</div>
		</div>
	</div>
</template>

/** * Component that represents a single row in the constant variables table. *
It allows viewing and editing of variable properties like type, value, forced
state etc. * Also provides comparison functionality between different versions
of the same variable. */
<script lang="ts" setup>
import { computed, Ref, ref, watch } from 'vue';
import {
	ConfigurationVariableType,
	typeInterface,
	typeOptions,
	valueAsString,
	valueConverter,
} from 'components/constantVariables/constantVariable';
import ActionsButton from 'components/variableActions/actionsButton.vue';
import type { ActionTarget } from 'components/variableActions/useVariableActions';
import TypeSelect from 'components/basic/typeSelect.vue';
import PasswordValue from 'components/configuration/passwordValue.vue';
import { keepsSaved, PasswordSource } from 'components/configuration/passwords';
import { isEqual } from 'lodash';

//====================================================
// Props
//====================================================
/**
 * Props interface for the ConstantVariableRow component
 * @property {number} grid - Number of grid columns (2 or 3)
 * @property {string} rowId - Identity among the rows, see useVariableViews
 * @property {string} name - Name of the variable
 * @property {ConfigurationVariableType} type - Type of the variable
 * @property {string|number|Array<string>|boolean|null|undefined} value - Value of the variable
 * @property {string} [valueKey] - Key for AWS secret type variables
 * @property {boolean} forced - Whether the variable is forced (not editable in configuration)
 * @property {boolean} addIfAbsent - Whether to add variable if not present in configuration
 * @property {boolean} [deleted] - Whether the variable is marked as deleted
 * @property {boolean} [isNew] - Whether the variable is newly added
 * @property {boolean} [disable] - Whether the variable controls are disabled
 * @property {Object} [currentArchive] - Archive version of the variable for comparison
 * @property {Object} [currentVersion] - Current version of the variable
 * @property {boolean} [cells] - In a treegrid, which needs its parts to be cells
 */
const props = defineProps<{
	grid: number;
	rowId: string;
	name: string;
	type: ConfigurationVariableType;
	value: string | number | Array<string> | boolean | null | undefined;
	valueKey?: string | undefined;
	forced: boolean;
	addIfAbsent: boolean;
	deleted?: boolean | undefined;
	isNew?: boolean | undefined;
	disable?: boolean | undefined;
	currentArchive?:
		| {
				type: ConfigurationVariableType;
				value: string | number | Array<string> | boolean | null | undefined;
				forced: boolean;
				valueKey?: string | undefined;
				addIfAbsent: boolean;
				source?: PasswordSource | undefined;
				valueState?: string | undefined;
		  }
		| undefined;
	currentVersion?:
		| {
				type: ConfigurationVariableType;
				value: string | number | Array<string> | boolean | null | undefined;
				forced: boolean;
				addIfAbsent: boolean;
		  }
		| undefined;
	// Passwords: where the saved value is, and whether it can be decrypted
	source?: PasswordSource | undefined;
	valueState?: string | undefined;
	cells?: boolean | undefined;
}>();

defineSlots<{
	// The name as shown, when that is not the whole of it
	name(): unknown;
}>();

//====================================================
// Methods
//====================================================
/**
 * getTypeIcon
 * @param type
 */
const getTypeIcon = (type: string) => {
	const found = typeOptions.find((el) => {
		return el.value === type;
	});

	if (found) {
		return found.icon;
	}

	return '';
};

/**
 * removeVariable
 */
const removeVariable = () => {
	emit('removeVariable', localName.value);
};

/**
 * revert
 */
const revert = () => {
	if (props.deleted) {
		emit('addVariable', {
			name: localName.value,
			type: props.currentArchive?.type,
			value: props.currentArchive?.value,
			valueKey: props.currentArchive?.valueKey,
			forced: props.currentArchive?.forced,
			addIfAbsent: props.currentArchive?.addIfAbsent,
			// A password comes back with its saved value
			source: props.currentArchive?.source,
			valueState: props.currentArchive?.valueState,
		});

		return;
	}

	if (
		props.currentArchive?.type &&
		localType.value.value !== props.currentArchive?.type
	) {
		const value = typeOptions.find((el: typeInterface) => {
			return el.value === props.currentArchive?.type;
		});
		if (value !== undefined) {
			localType.value = value;
		}
	}

	if (
		props.currentArchive?.forced !== undefined &&
		localForced.value !== props.currentArchive?.forced
	) {
		localForced.value = props.currentArchive.forced;
	}

	if (
		props.currentArchive?.addIfAbsent !== undefined &&
		localAddIfAbsent.value !== props.currentArchive?.addIfAbsent
	) {
		localAddIfAbsent.value = props.currentArchive?.addIfAbsent;
	}

	if (passwordChanged.value !== null) {
		// Back to the saved value
		localValue.value = undefined;
	} else if (
		props.currentArchive?.value !== undefined &&
		localValue.value !== props.currentArchive?.value
	) {
		localValue.value = props.currentArchive?.value;
	}

	if (
		props.currentArchive?.valueKey !== undefined &&
		localKey.value !== props.currentArchive?.valueKey
	) {
		localKey.value = props.currentArchive?.valueKey;
	}
};

//====================================================
// Data
//====================================================
/** Local copy of variable name */
const localName = ref(props.name);
/** Local copy of variable type */
const localType: Ref<typeInterface> = ref({
	label: '',
	value: props.type,
	icon: getTypeIcon(props.type),
});
/** Local copy of the variable value */
const localValue = ref(props.value);
/** Local copy of the AWS secret key */
const localKey = ref(props.valueKey);
/** Local copy of forced state */
const localForced = ref(props.forced);
/** Local copy of addIfAbsent state */
const localAddIfAbsent = ref(props.addIfAbsent);
/** Controls visibility of delete confirmation dialog */
const deleteDialog = ref(false);

/**
 * Whether a password differs from the archive, or null when it is not a
 * password with a saved value in both: values of passwords are not
 * compared, only whether the saved one is kept
 */
const passwordChanged = computed(() => {
	const archive = props.currentArchive;
	if (
		archive?.type !== ConfigurationVariableType.PASSWORD ||
		archive.value !== undefined ||
		!archive.source ||
		localType.value.value !== ConfigurationVariableType.PASSWORD
	) {
		return null;
	}

	return !keepsSaved(
		{ value: localValue.value, source: props.source },
		archive,
	);
});

//====================================================
// Computed
//====================================================
const revertEnabled = computed(() => {
	if (props.deleted) {
		return true;
	}

	if (!props.currentArchive) {
		return false;
	} else {
		const archive = props.currentArchive;
		return (
			archive.type !== localType.value.value ||
			(passwordChanged.value ??
				valueAsString(archive.value) !== valueAsString(localValue.value)) ||
			archive.addIfAbsent !== localAddIfAbsent.value ||
			archive.forced !== localForced.value ||
			archive.valueKey !== localKey.value
		);
	}
});

/**
 * The changes, or the removal, can be undone
 */
const canRevert = computed(
	() =>
		!props.disable &&
		(!!props.deleted || (!!props.currentArchive && revertEnabled.value)),
);

/**
 * What the menu of the row offers: only what can be done now
 */
const actionTarget = computed<ActionTarget>(() => ({
	kind: 'variable',
	id: props.rowId,
	name: props.name,
	deleted: !!props.deleted,
	revert: canRevert.value ? revert : undefined,
	remove:
		!props.disable && !props.deleted
			? () => (deleteDialog.value = true)
			: undefined,
}));

/**
 * wasModified
 */
const wasModified = computed(() => {
	if (props.deleted) {
		return true;
	}

	if (props.currentVersion) {
		const archive = props.currentVersion;
		return (
			archive.type !== localType.value.value ||
			(passwordChanged.value ??
				valueAsString(archive.value) !== valueAsString(localValue.value)) ||
			archive.addIfAbsent !== localAddIfAbsent.value ||
			archive.forced !== localForced.value
		);
	}

	return false;
});

//====================================================
// Emit
//====================================================
/**
 * Component events
 * @event removeVariable - Emitted when variable is deleted
 * @event update:value - Emitted when value changes
 * @event update:valueKey - Emitted when AWS key changes
 * @event update:type - Emitted when type changes
 * @event update:forced - Emitted when forced state changes
 * @event update:addIfAbsent - Emitted when addIfAbsent state changes
 * @event addVariable - Emitted when deleted variable is recreated
 */
const emit = defineEmits([
	'removeVariable',
	'update:value',
	'update:valueKey',
	'update:type',
	'update:forced',
	'update:addIfAbsent',
	'addVariable',
]);

//====================================================
// Watch
//====================================================
watch(
	localType,
	() => {
		// A password without a new value keeps the saved one
		if (
			localType.value.value !== ConfigurationVariableType.PASSWORD ||
			localValue.value !== undefined
		) {
			const converted = valueConverter(localValue.value, localType.value.value);
			// An equal copy of a list would count as an edit each time the row is
			// drawn, and everything about the constants would be worked out again
			if (!isEqual(converted, localValue.value)) {
				localValue.value = converted;
			}
		}
		// Only what differs: drawing a row is not an edit
		if (localType.value.value !== props.type) {
			emit('update:type', localType.value.value);
		}
		if (localValue.value !== props.value) {
			emit('update:value', localValue.value);
		}
	},
	{
		immediate: true,
	},
);

// At once: a field gives out what was typed as it loses the focus, which can
// be the last moment before its row is removed
const now = { flush: 'sync' } as const;

watch(localValue, () => emit('update:value', localValue.value), now);

watch(localForced, () => emit('update:forced', localForced.value), now);

watch(
	localAddIfAbsent,
	() => emit('update:addIfAbsent', localAddIfAbsent.value),
	now,
);

watch(localKey, () => emit('update:valueKey', localKey.value), now);

watch(
	() => props.value,
	() => {
		localValue.value = props.value;
	},
);

watch(
	() => props.type,
	(current) => {
		if (current !== localType.value.value) {
			localType.value = {
				label: '',
				value: current,
				icon: typeOptions.find((el) => el.value === current)?.label,
			};
		}
	},
);

watch(
	() => props.addIfAbsent,
	(current) => {
		localAddIfAbsent.value = current;
	},
);

watch(
	() => props.forced,
	(current) => {
		localForced.value = current;
	},
);

watch(
	() => props.valueKey,
	(current) => {
		localKey.value = current;
	},
);
</script>

<style scoped></style>
