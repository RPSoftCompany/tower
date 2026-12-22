<!-- What is known of a variable, to read. It is changed in its row. -->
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
					<div>
						<dt>Type</dt>
						<dd>{{ details.type }}</dd>
					</div>
					<div>
						<dt>State</dt>
						<dd v-for="state of details.states" :key="state">{{ state }}</dd>
					</div>
					<div v-if="details.constant">
						<dt>Set in the constants of</dt>
						<dd>{{ details.constant }}</dd>
					</div>
					<div v-for="flag of details.flags" :key="flag.label">
						<dt>{{ flag.label }}</dt>
						<dd>{{ flag.on ? 'On' : 'Off' }}</dd>
					</div>
					<div>
						<dt>Value</dt>
						<dd v-if="details.value.kind === 'password'">
							{{ details.value.state }}
							<div class="tower-variable-details__note">
								Passwords are not shown here. Show or replace it in its row.
							</div>
						</dd>
						<dd
							v-else-if="
								details.value.kind === 'list'
									? details.value.items.length === 0
									: details.value.text === ''
							"
							class="tower-variable-details__note"
						>
							Empty
						</dd>
						<dd
							v-else-if="details.value.kind === 'list'"
							aria-label="Value"
							class="tower-variable-details__text"
							role="group"
							tabindex="0"
						>
							<ul>
								<li v-for="(item, index) of details.value.items" :key="index">
									{{ item }}
								</li>
							</ul>
						</dd>
						<dd
							v-else
							aria-label="Value"
							class="tower-variable-details__text"
							role="group"
							tabindex="0"
						>
							{{ details.value.text }}
						</dd>
					</div>
					<div v-if="details.key">
						<dt>Key</dt>
						<dd class="tower-variable-details__path">{{ details.key }}</dd>
					</div>
					<div v-if="details.error">
						<dt>Validation error</dt>
						<dd class="tower-variable-details__error">{{ details.error }}</dd>
					</div>
					<div v-if="details.rules.length > 0">
						<dt>Validation rules</dt>
						<dd v-for="(rule, index) of details.rules" :key="index">
							{{ rule.text }}
							<code class="tower-variable-details__path">{{ rule.value }}</code>
						</dd>
					</div>
				</dl>
			</q-card-section>
			<q-card-actions align="right">
				<q-btn v-close-popup class="tower-btn-secondary" flat label="Close" />
			</q-card-actions>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
import { useId } from 'vue';
import { useQuasar } from 'quasar';
import CopyButton from 'components/basic/copyButton.vue';
import type { VariableDetails } from './variableDetails';

defineProps<{
	modelValue: boolean;
	/** None once the variable is gone */
	details: VariableDetails | undefined;
}>();

const emit = defineEmits<{ 'update:modelValue': [open: boolean]; hide: [] }>();

const $q = useQuasar();
const id = useId();
</script>
