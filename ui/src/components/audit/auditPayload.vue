<!--
  - Copyright RPSoft 2019,2026. All Rights Reserved.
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
	<!--
		What a request contained, as the server returns it: without credentials.
		Recorded content is shown as text, never as markup.
	-->
	<div class="tower-audit-payload">
		<div
			v-if="payload.state !== 'recorded'"
			:class="{
				'tower-audit-payload__state--withheld': payload.state === 'withheld',
			}"
			class="tower-audit-payload__state"
		>
			<q-icon :name="stateIcon" aria-hidden="true" size="1.25rem" />
			<div>
				<div class="tower-audit-payload__state-title">{{ stateTitle }}</div>
				<div v-if="stateText" class="tower-audit-payload__state-text">
					{{ stateText }}
				</div>
			</div>
		</div>

		<template v-else>
			<p
				v-if="removalText"
				class="tower-audit-payload__note"
				:data-removed="removed"
			>
				<q-icon aria-hidden="true" name="sym_o_shield_lock" size="1rem" />
				{{ removalText }}
			</p>
			<div class="tower-audit-payload__toolbar">
				<span class="tower-filter-count">{{
					payload.format === 'json' ? 'JSON' : 'Text'
				}}</span>
				<copy-button :label="`Copy ${NAMES[part]}`" :value="payload.text" />
			</div>
			<!-- A region that scrolls: reachable with the keyboard -->
			<pre
				:aria-label="NAMES[part]"
				:class="{ 'tower-audit-payload__code--error': part === 'error' }"
				class="tower-audit-payload__code"
				role="region"
				tabindex="0"
			><template v-if="payload.format === 'json'"><span
				v-for="(token, index) of tokens"
				:key="index"
				:class="`tower-json--${token.kind}`"
			>{{ token.text }}</span></template><template v-else>{{ payload.text }}</template></pre>
		</template>
	</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import CopyButton from 'components/basic/copyButton.vue';
import { AuditPart, AuditPayload, jsonTokensOf } from 'components/audit/audit';

const props = defineProps<{
	part: AuditPart;
	payload: AuditPayload;
}>();

const NAMES: Record<AuditPart, string> = {
	query: 'query parameters',
	body: 'request body',
	error: 'error details',
};

const tokens = computed(() =>
	props.payload.state === 'recorded' && props.payload.format === 'json'
		? jsonTokensOf(props.payload.text)
		: [],
);

const stateIcon = computed(() =>
	props.payload.state === 'withheld' ? 'sym_o_shield_lock' : 'sym_o_info',
);

const stateTitle = computed(() => {
	switch (props.payload.state) {
		case 'notRecorded':
			return {
				query: 'No query parameters recorded.',
				body: 'No request body recorded.',
				error: 'No error recorded for this event.',
			}[props.part];
		case 'empty':
			return {
				query: 'The request had no query parameters.',
				body: 'The request body was empty.',
				error: 'No error recorded for this event.',
			}[props.part];
		case 'withheld':
			return {
				unparseable: 'Withheld for security reasons',
				unsupported: 'Unavailable',
				historical: 'Error details withheld.',
				omitted: 'Error message not recorded.',
			}[props.payload.reason];
		default:
			return '';
	}
});

const stateText = computed(() => {
	if (props.payload.state !== 'withheld') {
		return '';
	}

	return {
		unparseable: `Some recorded information is unavailable because it may contain sensitive data: the ${NAMES[props.part]} could not be checked for credentials.`,
		unsupported: `The ${NAMES[props.part]} is recorded in a form Tower cannot show safely.`,
		historical:
			'This historical error description may contain sensitive information and cannot be safely displayed.',
		omitted:
			'The message of this error may have contained sensitive information, so it was not saved. The outcome and HTTP status code are kept.',
	}[props.payload.reason];
});

// Removal is said only where the server knows it happened
const removed = computed(() => {
	if (props.payload.state !== 'recorded') {
		return '';
	}

	if (props.payload.redactedBeforeSaving && props.payload.redactedOnReading) {
		return 'both';
	}

	if (props.payload.redactedBeforeSaving) {
		return 'beforeSaving';
	}

	return props.payload.redactedOnReading ? 'onReading' : '';
});

const removalText = computed(
	() =>
		({
			both: 'Sensitive values were removed before the event was saved, and more when it was read.',
			beforeSaving:
				props.part === 'error'
					? 'The error message was not saved, as it may have contained sensitive information. Only the type and code of the error are shown.'
					: 'Sensitive values were removed before the event was saved.',
			onReading:
				'Sensitive values have been removed from the recorded payload as it was read.',
			'': '',
		})[removed.value],
);
</script>
