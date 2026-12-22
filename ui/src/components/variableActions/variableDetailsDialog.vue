<!-- What is known of a variable, to read. It is changed in its row; in the
     versions compared it is only read, each version by itself. -->
<template>
	<q-dialog
		:aria-labelledby="`${id}-title`"
		:maximized="$q.screen.lt.sm"
		:model-value="modelValue"
		no-refocus
		@hide="emit('hide')"
		@update:model-value="emit('update:modelValue', $event)"
	>
		<q-card class="tower-variable-details">
			<q-card-section>
				<h2
					:id="`${id}-title`"
					class="text-h6 tw:m-0"
					data-autofocus
					tabindex="-1"
				>
					Variable details
				</h2>
			</q-card-section>
			<q-card-section v-if="details" class="tower-variable-details__body">
				<dl>
					<div>
						<dt>
							Full name
							<copy-button
								:value="details.name"
								label="Copy full variable name"
							/>
						</dt>
						<dd
							aria-label="Full name"
							class="tower-variable-details__text"
							role="group"
							tabindex="0"
						>
							{{ details.name }}
						</dd>
					</div>
					<div v-if="details.group !== undefined">
						<dt>Group</dt>
						<dd
							v-if="details.group !== ''"
							class="tower-variable-details__path"
						>
							{{ details.group }}
						</dd>
						<dd v-else>None: at the top of the tree</dd>
					</div>
					<template v-if="row">
						<div>
							<dt>Type</dt>
							<dd>{{ row.type }}</dd>
						</div>
						<div>
							<dt>State</dt>
							<dd v-for="state of row.states" :key="state">
								{{ state }}
							</dd>
						</div>
						<div v-if="row.constant">
							<dt>Set in the constants of</dt>
							<dd>{{ row.constant }}</dd>
						</div>
						<div v-for="flag of row.flags" :key="flag.label">
							<dt>{{ flag.label }}</dt>
							<dd>{{ flag.on ? 'On' : 'Off' }}</dd>
						</div>
						<div>
							<dt>Value</dt>
							<variable-details-value :value="row.value">
								Passwords are not shown here. Show or replace it in its row.
							</variable-details-value>
						</div>
						<div v-if="row.key">
							<dt>Key</dt>
							<dd class="tower-variable-details__path">
								{{ row.key }}
							</dd>
						</div>
						<div v-if="row.error">
							<dt>Validation error</dt>
							<dd class="tower-variable-details__error">
								{{ row.error }}
							</dd>
						</div>
						<div v-if="row.rules.length > 0">
							<dt>Validation rules</dt>
							<dd v-for="(rule, index) of row.rules" :key="index">
								{{ rule.text }}
								<code class="tower-variable-details__path">{{
									rule.value
								}}</code>
							</dd>
						</div>
					</template>
				</dl>
				<section
					v-for="version of versions"
					:key="version.id"
					:aria-label="`${version.reference}${version.baseline ? ', baseline' : ''}: ${version.path}, ${version.version}`"
					class="tower-variable-details__version"
				>
					<h3 class="tower-variable-details__source">
						<span aria-hidden="true" class="tower-compare-reference">{{
							version.reference
						}}</span>
						<span class="tw:min-w-0">
							<span class="tower-path-text">{{ version.path }}</span>
							<span class="tower-variable-details__note"
								>{{ version.version
								}}{{ version.baseline ? ' · Baseline' : '' }}</span
							>
						</span>
					</h3>
					<dl v-if="version.found">
						<div>
							<dt>Type</dt>
							<dd>{{ version.found.type }}</dd>
						</div>
						<div>
							<dt>Value</dt>
							<variable-details-value :value="version.found.value">
								Passwords are not shown here.
							</variable-details-value>
						</div>
						<div v-if="version.found.key">
							<dt>Key</dt>
							<dd class="tower-variable-details__path">
								{{ version.found.key }}
							</dd>
						</div>
					</dl>
					<p v-else class="tower-variable-details__note tw:m-0">
						Variable doesn't exist in this version
					</p>
				</section>
			</q-card-section>
			<q-card-actions align="right">
				<q-btn v-close-popup class="tower-btn-secondary" flat label="Close" />
			</q-card-actions>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
import { computed, useId } from 'vue';
import { useQuasar } from 'quasar';
import CopyButton from 'components/basic/copyButton.vue';
import VariableDetailsValue from './variableDetailsValue.vue';
import type { VariableDetails } from './variableDetails';

const props = defineProps<{
	modelValue: boolean;
	/** None once the variable is gone */
	details: VariableDetails | undefined;
}>();

const emit = defineEmits<{ 'update:modelValue': [open: boolean]; hide: [] }>();

const $q = useQuasar();
const id = useId();

const row = computed(() =>
	props.details && 'states' in props.details ? props.details : undefined,
);
const versions = computed(() =>
	props.details && 'versions' in props.details ? props.details.versions : [],
);
</script>
