<template>
	<settings-section title="General">
		<q-input
			v-model="form.name"
			label="Display name"
			aria-label="Display name"
			outlined
			stack-label
		/>
		<q-toggle v-model="form.enabled" label="Enable provider" />
	</settings-section>
	<settings-section
		title="Identity provider"
		:description="
			locked
				? 'To change the client registration, tenant or issuer, add a new provider.'
				: 'The identity registration is fixed after the first save.'
		"
	>
		<q-input
			v-if="p.type === 'oidc'"
			v-model="form.issuer"
			:readonly="locked"
			outlined
			stack-label
			label="Issuer URL"
			aria-label="Issuer URL"
			hint="Use an HTTPS issuer approved in TOWER_IDP_TRUST."
		/>
		<q-input
			v-if="p.type === 'entra'"
			v-model="form.tenantId"
			:readonly="locked"
			outlined
			stack-label
			label="Tenant ID"
			aria-label="Tenant ID"
			hint="Use the directory’s tenant GUID."
		/>
		<q-input
			v-model="form.clientId"
			:readonly="locked"
			outlined
			stack-label
			label="Client ID"
			aria-label="Client ID"
			autocomplete="off"
		/>
		<credential-field
			v-if="
				needsClientSecret(p.type, form) ||
				p.configuration.clientSecretConfigured
			"
			v-model="form.clientSecret"
			:configured="p.configuration.clientSecretConfigured"
			hidden-text="Leave this unchanged to keep the saved secret."
			label="Client secret"
			noun="secret"
			stack-label
		/>
		<q-input
			v-if="p.callbackUrl"
			:model-value="p.callbackUrl"
			label="Redirect URI"
			aria-label="Redirect URI"
			readonly
			outlined
			stack-label
			autogrow
			type="textarea"
			hint="Generated from Tower’s public deployment URL. Register this exact URI with the provider."
		>
			<template #append
				><q-btn
					flat
					round
					icon="sym_o_content_copy"
					aria-label="Copy redirect URI"
					@click="copyUri"
			/></template>
		</q-input>
		<div v-else role="status">
			Set TOWER_PUBLIC_URL in the deployment to generate the redirect URI.
		</div>
	</settings-section>
	<settings-section title="Authentication settings">
		<div>
			Requested scopes <code>{{ scopes }}</code>
		</div>
		<q-input
			v-if="!social(p.type)"
			v-model="form.usernameClaim"
			outlined
			stack-label
			label="Username claim"
			aria-label="Username claim"
			hint="A claim containing the Tower username. The verified subject identifies the account."
		/>
	</settings-section>
	<membership-fields
		v-model="form"
		:busy="busy"
		:p="p"
		:registry="registry"
		@remove="emit('remove', $event)"
	/>
	<settings-section
		v-if="social(p.type)"
		title="Access restrictions"
		description="Enter one or more names separated by commas."
	>
		<q-input
			v-model="form.allowed"
			outlined
			stack-label
			:label="allowedLabel"
			:aria-label="allowedLabel"
		/>
	</settings-section>
	<q-expansion-item
		v-if="p.type === 'oidc'"
		v-model="advanced"
		label="Advanced settings"
		class="tower-settings-section"
	>
		<div class="tower-connection-fields tw:p-4">
			<q-select
				v-model="form.algorithm"
				label="ID token signature algorithm"
				:options="['RS256', 'HS256']"
				outlined
				stack-label
				hint="HS256 requires a client secret. RS256 uses the issuer’s public keys."
			/>
			<credential-field
				v-model="form.transactionSecret"
				:configured="p.configuration.transactionSecretConfigured"
				hidden-text="Used to verify sign-in transactions."
				label="Transaction secret"
				noun="transaction secret"
				stack-label
				hint="Use a separate secret of at least 32 characters."
			/>
		</div>
	</q-expansion-item>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { copyToClipboard, useQuasar } from 'quasar';
import SettingsSection from './settingsSection.vue';
import CredentialField from 'components/connections/credentialField.vue';
import MembershipFields from './membershipFields.vue';
import type { Mapping, Mappings } from './useMappings';
import {
	needsClientSecret,
	social,
	type Registration,
	type Form,
} from './providers';
const { p, problem } = defineProps<{
	p: Registration;
	problem: string;
	registry: Mappings;
	busy: boolean;
}>();
const emit = defineEmits<{ remove: [mapping: Mapping] }>();
const form = defineModel<Form>({ required: true });
const $q = useQuasar();
const locked = computed(() => !!p.revision);
const scopes = computed(() => {
	if (p.type === 'github') return 'read:org';
	if (p.type === 'google') return 'openid email';
	const extra = !form.value.membership
		? ''
		: p.type === 'entra'
			? ' https://graph.microsoft.com/User.Read'
			: form.value.scope.trim() && ' ' + form.value.scope.trim();
	return 'openid profile email' + extra;
});
const allowedLabel = computed(() =>
	p.type === 'google' ? 'Allowed domains' : 'Allowed organizations',
);
const advanced = ref(false);
watch(
	() => problem,
	(value) => {
		if (value.includes('transaction secret')) advanced.value = true;
	},
	{ immediate: true },
);
watch(
	() => needsClientSecret(p.type, form.value),
	(needed) => {
		if (!needed && !p.configuration.clientSecretConfigured)
			form.value.clientSecret = undefined;
	},
);
async function copyUri() {
	try {
		await copyToClipboard(p.callbackUrl!);
		$q.notify({ message: 'Redirect URI copied', position: 'top' });
	} catch {
		$q.notify({
			message: 'Select the redirect URI and copy it manually.',
			position: 'top',
		});
	}
}
</script>
