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
	<div class="tw:relative">
		<q-dialog v-model="deleteDialog" persistent>
			<q-card class="tw:min-w-[30%]">
				<q-card-section>
					<div class="text-h6">Remove variable</div>
				</q-card-section>

				<q-card-section>
					Are you sure you want to remove
					<span class="tw:italic">{{ localName }}</span>?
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
			:class="{
				'tower-row--error': !!shownError,
			}"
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
				<div class="tw:my-auto tw:min-w-0">
					<div>
						<slot name="name">{{ localName }}</slot>
					</div>
					<div
						v-if="isConstantVariable"
						class="tower-constant-label"
						:class="{ 'tower-constant-label--forced': forcedByConstant }"
					>
						<q-icon
							:name="forcedByConstant ? 'sym_o_lock' : 'sym_o_bookmark'"
							size="0.875rem"
						/>
						{{ forcedByConstant ? 'Forced constant' : 'Constant' }}
						<template v-if="sourceModel">
							·
							{{ sourceBase ? `${sourceBase}: ` : ''
							}}{{ sourceModel }}</template
						>
						<q-tooltip :delay="300" class="tw:max-w-xs">
							{{ constantExplanation }}
						</q-tooltip>
					</div>
				</div>
			</div>
			<div
				v-if="!deleted"
				class="tower-row__controls tw:flex tw:self-center tw:items-center"
			>
				<!-- Type -->
				<div
					:role="cells ? 'gridcell' : undefined"
					class="tower-row__type tw:flex-none tw:self-center"
				>
					<type-select v-model="localType" :disabled="forced" />
				</div>
				<!-- value -->
				<div
					:role="cells ? 'gridcell' : undefined"
					class="tower-row__value tw:relative tw:flex-1 tw:min-w-0 tw:mx-2"
				>
					<span
						v-if="wasModified && !isConstantVariable && !deleted"
						class="tower-modified"
					>
						<span class="sr-only">Modified</span>
						<q-tooltip>Modified</q-tooltip>
					</span>
					<!-- Values that cannot be edited here read as values, not as
					     disabled editors -->
					<div v-if="forced" class="tw:flex tw:items-center tw:gap-1">
						<password-value
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.PASSWORD
							"
							:model-value="
								typeof localValue === 'string' ? localValue : undefined
							"
							:name="localName"
							:reveal-source="revealSource"
							:source="source"
							:value-state="valueState"
							@unreadable="
								emit(
									'passwordUnreadable',
									isConstantVariable ? 'constant' : 'configuration',
									localName,
								)
							"
							readonly
						/>
						<div
							v-else
							:aria-label="`Value of ${localName}`"
							class="tower-readonly-value"
							role="group"
						>
							<span
								:class="{
									'tw:whitespace-pre-wrap':
										(localType as typeInterface)?.value ===
										ConfigurationVariableType.TEXT,
								}"
								class="tower-readonly-value__text"
								>{{ readOnlyText }}</span
							>
						</div>
						<!-- A forced constant can only be changed where it is set -->
						<span
							v-if="forcedByConstant"
							aria-label="Cannot be changed here"
							class="tower-row__lock"
							role="img"
							tabindex="0"
						>
							<q-icon name="sym_o_lock" />
							<q-tooltip :delay="300" class="tw:max-w-xs">{{
								constantExplanation
							}}</q-tooltip>
						</span>
					</div>
					<template v-else>
						<!-- String -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.STRING
							"
						>
							<q-input
								:aria-label="`Value of ${localName}`"
								v-model="localValue as string"
								:debounce="300"
								:disable="forced"
								:error="!!shownError"
								:error-message="shownError"
								:hide-bottom-space="true"
								color="secondary"
								dense
							/>
						</template>
						<!-- Password -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.PASSWORD
							"
						>
							<password-value
								v-model="localValue as string | undefined"
								:error="shownError"
								:name="localName"
								:readonly="forced"
								:reveal-source="revealSource"
								:source="source"
								:value-state="valueState"
								@unreadable="
									emit(
										'passwordUnreadable',
										isConstantVariable ? 'constant' : 'configuration',
										localName,
									)
								"
							/>
						</template>
						<!-- Number -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.NUMBER
							"
						>
							<q-input
								:aria-label="`Value of ${localName}`"
								v-model="localValue"
								:disable="forced"
								:error="!!shownError"
								:error-message="shownError"
								:hide-bottom-space="true"
								color="secondary"
								dense
								input-debounce="300"
								type="number"
							/>
						</template>
						<!-- Boolean -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.BOOLEAN
							"
						>
							<q-btn-toggle
								class="tower-boolean"
								v-model="localValue"
								:disable="forced"
								:options="[
									{ label: 'True', value: true },
									{ label: 'False', value: false },
								]"
								:toggle-color="!!shownError ? 'negative' : 'secondary'"
								toggle-text-color="primary"
								dense
								unelevated
							/>
							<div
								v-if="!!shownError"
								class="tw:text-negative tw:pt-2 tw:pb-px booleanErrorField tw:wrap-break-word"
							>
								{{ shownError }}
							</div>
						</template>
						<!-- Text -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.TEXT
							"
						>
							<q-input
								:aria-label="`Value of ${localName}`"
								v-model="localValue"
								:disable="forced"
								:error="!!shownError"
								:error-message="shownError"
								:hide-bottom-space="true"
								color="secondary"
								dense
								type="textarea"
							/>
						</template>
						<!-- List -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.LIST
							"
						>
							<q-select
								:aria-label="`Value of ${localName}`"
								v-model="localValue"
								:disable="forced"
								:error="!!shownError"
								:error-message="shownError"
								:class="{
									configurationVariableSelectModified:
										wasModified && !shownError,
								}"
								:hide-bottom-space="true"
								color="secondary"
								dense
								hide-dropdown-icon
								input-debounce="300"
								multiple
								new-value-mode="add"
								use-chips
								use-input
							>
							</q-select>
						</template>
						<!-- Vault -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.VAULT
							"
						>
							<q-input
								:aria-label="`Value of ${localName}`"
								v-model="localValue"
								:disable="forced"
								:error="!!shownError"
								:error-message="shownError"
								:hide-bottom-space="true"
								color="secondary"
								dense
								input-debounce="300"
							/>
						</template>
						<!-- AWS -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.AWS
							"
						>
							<div class="tw:flex tw:gap-1">
								<q-input
									:aria-label="`Value of ${localName}`"
									v-model="localValue"
									class="tw:grow"
									:disable="forced"
									:error="!!shownError"
									label="Secret name"
									:error-message="shownError"
									:hide-bottom-space="true"
									color="secondary"
									dense
									input-debounce="300"
								/>
								<q-input
									v-model="localKey"
									class="tw:grow"
									:disable="forced"
									label="Key"
									:hide-bottom-space="true"
									color="secondary"
									dense
									input-debounce="300"
								/>
							</div>
						</template>
						<!-- Azure -->
						<template
							v-if="
								(localType as typeInterface)?.value ===
								ConfigurationVariableType.AZURE
							"
						>
							<q-input
								:aria-label="`Value of ${localName}`"
								v-model="localValue"
								:disable="forced"
								:error="!!shownError"
								:error-message="shownError"
								:hide-bottom-space="true"
								color="secondary"
								dense
								input-debounce="300"
							/>
						</template>
					</template>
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
				:aria-colspan="cells ? 3 : undefined"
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
import { isEqual, isNil } from 'lodash';
import { ConfigurationVariable } from 'components/configuration/configuration';

//====================================================
// Props
//====================================================
const props = defineProps<{
	grid: number;
	// Its identity among the rows, see useVariableViews
	rowId: string;
	name: string;
	type: ConfigurationVariableType;
	value?: string | number | Array<string> | boolean | null | undefined;
	valueKey?: string | undefined;
	deleted?: boolean | undefined;
	isConstantVariable?: boolean | undefined;
	forced?: boolean | undefined;
	allowDelete?: boolean | undefined;
	error?: string | undefined;
	disable?: boolean | undefined;
	showDiff?: boolean | undefined;
	sourceBase?: string | undefined;
	sourceModel?: string | undefined;
	constantForced?: boolean | undefined;
	currentArchive?: ConfigurationVariable | undefined;
	// Passwords: where the saved value is, and whether it can be decrypted
	source?: PasswordSource | undefined;
	revealSource?: PasswordSource | undefined;
	valueState?: string | undefined;
	// In a treegrid, which needs its parts to be cells
	cells?: boolean | undefined;
}>();

defineSlots<{
	// The name as shown, when that is not the whole of it
	name(): unknown;
}>();

//====================================================
// Emits
//====================================================
const emit = defineEmits([
	'removeVariable',
	'update:value',
	'update:type',
	'update:valueKey',
	'passwordUnreadable',
	'addVariable',
]);

//====================================================
// Data
//====================================================
const localName = ref(props.name);
const localType: Ref<typeInterface | string> = ref('');
const localValue = ref(props.value);
const localKey = ref(props.valueKey);
const deleteDialog = ref(false);

/**
 * The value comes from a constant variable that overrides the configuration
 */
const forcedByConstant = computed(() => {
	return !!props.isConstantVariable && !!props.constantForced;
});

/**
 * The value as text, for rows that cannot be edited
 */
const readOnlyText = computed(() => {
	const type = (localType.value as typeInterface)?.value;
	if (
		type === ConfigurationVariableType.LIST &&
		Array.isArray(localValue.value)
	) {
		return localValue.value.join(', ');
	}
	if (type === ConfigurationVariableType.AWS && localKey.value) {
		return `${valueAsString(localValue.value)} : ${localKey.value}`;
	}

	return valueAsString(localValue.value);
});

const shownError = computed(() => props.error);

/**
 * Tooltip of the label of a constant variable
 */
const constantExplanation = computed(() => {
	const source = [props.sourceBase, props.sourceModel]
		.filter((el) => !!el)
		.join(' ');
	const where = source ? ` in the constant variables of ${source}` : '';

	return forcedByConstant.value
		? `Set${where}. It overrides the value of this configuration, so it can only be changed there.`
		: `Set${where} and added because this configuration does not have it. Changing it here keeps a value for this configuration only.`;
});

//====================================================
// Methods
//====================================================
/**
 * Retrieves the corresponding icon for the given type.
 * @param {string} type - The type for which the icon should be retrieved.
 * @returns {string} The icon associated with the given type. If the type is not found, an empty string is returned.
 */
const getTypeIcon = (type: string): string => {
	const found = typeOptions.find((el) => el.value === type);
	return found ? found.icon : '';
};

/**
 * Initializes the localType ref based on the prop type.
 * @param {ConfigurationVariableType | typeInterface} typeProp - The type from props.
 */
const initializeLocalType = (
	typeProp: ConfigurationVariableType | typeInterface,
) => {
	if (typeof typeProp === 'string') {
		localType.value = {
			label: '',
			value: typeProp,
			valueKey: '',
			icon: getTypeIcon(typeProp),
		};
	} else {
		localType.value = typeProp;
	}
};

/**
 * Removes a variable by emitting a 'removeVariable' event.
 */
const removeVariable = () => {
	emit('removeVariable', localName.value);
};

/**
 * Adds a variable, typically used when a deleted variable is "reverted" back.
 * @param {ConfigurationVariable} variable - The variable to add.
 */
const addVariable = (variable: ConfigurationVariable) => {
	emit('addVariable', variable);
};

/**
 * Reverts the local state or configuration to align with current archive or deleted properties.
 */
const revert = () => {
	if (props.deleted) {
		const variable: ConfigurationVariable = {
			name: localName.value,
			type: props.currentArchive?.type ?? ConfigurationVariableType.STRING,
			value: props.currentArchive?.value,
			// A password comes back with its saved value
			source: props.currentArchive?.source,
			valueState: props.currentArchive?.valueState,
		};
		if (props.currentArchive?.type === ConfigurationVariableType.AWS) {
			variable.valueKey = props.currentArchive?.valueKey;
		}
		addVariable(variable);
		return;
	}

	if (props.currentArchive) {
		if (
			props.currentArchive.type &&
			localTypeComputed.value !== props.currentArchive.type
		) {
			const foundType = typeOptions.find((el: typeInterface) => {
				return el.value === props.currentArchive?.type;
			});
			if (foundType) {
				localType.value = foundType;
			}
		}

		if (isSavedPassword(props.currentArchive)) {
			// Back to the saved value
			localValue.value = undefined;
		} else if (
			props.currentArchive.value !== undefined &&
			localValue.value !== props.currentArchive.value
		) {
			localValue.value = props.currentArchive.value;
		}

		if (!isNil(props.currentArchive.valueKey)) {
			localKey.value = props.currentArchive.valueKey;
		}
	}
};

//====================================================
// Computed
//====================================================
/**
 * Computed property indicating if revert functionality is enabled.
 */
const revertEnabled = computed(() => {
	if (props.deleted) {
		return true;
	}
	if (!props.currentArchive) {
		return false;
	}

	const archive = props.currentArchive;
	const currentLocalTypeValue = localTypeComputed.value;

	if (passwordChanged.value !== null) {
		return passwordChanged.value;
	}

	if (currentLocalTypeValue === ConfigurationVariableType.AWS) {
		if (localKey.value !== archive.valueKey) {
			return true;
		}
	}

	return (
		archive.type !== currentLocalTypeValue ||
		valueAsString(archive.value) !== valueAsString(localValue.value)
	);
});

/**
 * The changes, or the removal, can be undone
 */
const canRevert = computed(
	() =>
		!props.forced &&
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
		props.allowDelete && !props.deleted
			? () => (deleteDialog.value = true)
			: undefined,
}));

/**
 * Computed property indicating if the variable was modified.
 */
const wasModified = computed(() => {
	if (props.deleted) {
		return true;
	}
	if (!props.currentArchive && !props.isConstantVariable) {
		return true;
	} else if (props.currentArchive) {
		const archive = props.currentArchive;
		const currentLocalTypeValue = localTypeComputed.value;

		if (passwordChanged.value !== null) {
			return passwordChanged.value;
		}

		return (
			archive.type !== currentLocalTypeValue ||
			valueConverter(archive.value, ConfigurationVariableType.STRING) !==
				valueConverter(localValue.value, ConfigurationVariableType.STRING)
		);
	}
	return false;
});

/**
 * A password of the archive, with a saved value
 */
const isSavedPassword = (variable?: ConfigurationVariable) =>
	variable?.type === ConfigurationVariableType.PASSWORD &&
	variable.value === undefined &&
	!!variable.source;

/**
 * Whether a password differs from the archive, or null when it is not a
 * password in both: values of passwords are not compared, only whether the
 * saved one is kept
 */
const passwordChanged = computed(() => {
	const archive = props.currentArchive;
	if (
		!isSavedPassword(archive) ||
		localTypeComputed.value !== ConfigurationVariableType.PASSWORD
	) {
		return null;
	}

	return !keepsSaved(
		{ value: localValue.value, source: props.source },
		archive,
	);
});

/**
 * Computed property for the actual string value of localType.
 */
const localTypeComputed = computed(() => {
	return typeof localType.value === 'string'
		? localType.value
		: localType.value.value;
});

//====================================================
// Watchers
//====================================================
// Initialize localType on component setup
initializeLocalType(props.type);

watch(
	localType,
	(newValue, oldValue) => {
		const currentLocalTypeValue = localTypeComputed.value;
		// A password without a new value keeps the saved one
		if (
			currentLocalTypeValue !== ConfigurationVariableType.PASSWORD ||
			localValue.value !== undefined
		) {
			const converted = valueConverter(
				localValue.value,
				currentLocalTypeValue as ConfigurationVariableType,
			);
			// An equal copy of a list would count as an edit each time the row is
			// drawn, and everything about the configuration would be worked out
			// again
			if (!isEqual(converted, localValue.value)) {
				localValue.value = converted;
			}
		}
		// Only what differs: drawing a row is not an edit. Even an undefined
		// value would be one, for a saved password, which has no value at all.
		if (currentLocalTypeValue !== props.type) {
			emit('update:type', currentLocalTypeValue);
		}
		if (localValue.value !== props.value) {
			emit('update:value', localValue.value);
		}

		// Only add variable if it's a constant variable and not forced, and it's not the initial setup.
		// The initial setup is handled by calling initializeLocalType and the immediate watch.
		if (
			props.isConstantVariable &&
			!props.forced &&
			oldValue !== undefined // Check to ensure it's not the initial immediate run
		) {
			emit('addVariable', {
				name: localName.value,
				type: currentLocalTypeValue,
				value: localValue.value,
			});
		}
	},
	{
		immediate: true,
	},
);

// At once: a field gives out what was typed as it loses the focus, which can
// be the last moment before its row is removed
watch(
	localValue,
	(newValue, oldValue) => {
		emit('update:value', newValue);
		if (
			props.isConstantVariable &&
			!props.forced &&
			oldValue !== undefined // Check to ensure it's not the initial immediate run
		) {
			emit('addVariable', {
				name: localName.value,
				type: localTypeComputed.value,
				value: newValue,
			});
		}
	},
	{ flush: 'sync' },
);

watch(
	localKey,
	(newValue) => {
		emit('update:valueKey', newValue);
	},
	{ flush: 'sync' },
);

watch(
	() => props.value,
	(current) => {
		if (current !== localValue.value) {
			localValue.value = current;
		}
	},
);

watch(
	() => props.type,
	(current) => {
		if (current !== localType.value) {
			initializeLocalType(current);
		}
	},
);
</script>

<style lang="scss"></style>
