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
	<div class="tw:h-full tw:flex tw:flex-col">
		<div class="tw:flex-none">
			<h1>Settings</h1>
			<p class="tower-page-description">
				Manage Tower's security, configuration and integrations.
			</p>
			<q-tabs v-model="groupTab" align="left" class="tower-tabs" dense>
				<q-tab label="Users and permissions" name="usersAndPermissions" />
				<q-tab label="Configuration" name="configurationSettings" />
				<q-tab label="API" name="api" />
				<q-tab label="Connections" name="connections" />
				<q-tab label="Audit" name="audit" />
			</q-tabs>
		</div>
		<div class="tower-settings-body">
			<!-- Sections of the category, when it has more than one -->
			<settings-context-nav
				v-if="currentTabs.length > 1"
				v-model="selectedNode"
				:items="currentTabs"
				:label="`Sections of ${currentTabLabel}`"
				class="tower-settings-body__nav"
			/>
			<div class="tower-settings-body__content">
				<router-view v-slot="{ Component }">
					<transition
						enter-active-class="animated fadeIn"
						leave-active-class="animated fadeOut"
						mode="out-in"
					>
						<component :is="Component" />
					</transition>
				</router-view>
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue';
import SettingsContextNav from 'components/settings/settingsContextNav.vue';
import { useRoute, useRouter } from 'vue-router';
import { navigationStore } from 'stores/navigation';

//====================================================
// Interfaces
//====================================================
interface Tab {
	label: string;
	url: string;
	icon: string;
}

//====================================================
// Const
//====================================================
const route = useRoute();
const router = useRouter();
const navigationSt = navigationStore();

const baseUrl = '/settings';

const usersAndPermissions: Array<Tab> = [
	{
		label: 'Users',
		url: 'users',
		icon: 'sym_o_person',
	},
	{
		label: 'Groups',
		url: 'groups',
		icon: 'sym_o_group',
	},
	{
		label: 'Custom permissions',
		url: 'permissions',
		icon: 'sym_o_admin_panel_settings',
	},
	{ label: 'Authentication', url: 'authentication', icon: 'sym_o_passkey' },
];

const configurationSettings: Array<Tab> = [
	{
		label: 'Base models',
		url: 'models',
		icon: 'sym_o_schema',
	},
	{
		label: 'Promotions',
		url: 'promotions',
		icon: 'sym_o_stairs',
	},
];

const api: Array<Tab> = [
	{
		label: 'Hooks',
		url: 'hooks',
		icon: 'sym_o_webhook',
	},
	{
		label: 'Endpoints and templates',
		url: 'endpointsAndTemplates',
		icon: 'sym_o_api',
	},
];

const audit: Array<Tab> = [
	{
		label: 'Logs',
		url: 'logs',
		icon: 'sym_o_receipt_long',
	},
];

const connections: Array<Tab> = [
	{
		label: 'LDAP',
		url: 'connections/ldap',
		icon: 'sym_o_account_tree',
	},
	{
		label: 'Vault',
		url: 'connections/vault',
		icon: 'sym_o_lock',
	},
	{
		label: 'SCP',
		url: 'connections/scp',
		icon: 'sym_o_terminal',
	},
	{
		label: 'Secrets Manager',
		url: 'connections/aws',
		icon: 'sym_o_cloud',
	},
	{
		label: 'Key Vault',
		url: 'connections/azure',
		icon: 'sym_o_key',
	},
	{
		label: 'Kubernetes',
		url: 'connections/kubernetes',
		icon: 'sym_o_deployed_code',
	},
];

const groups: Record<string, Array<Tab>> = {
	usersAndPermissions,
	configurationSettings,
	api,
	connections,
	audit,
};

//====================================================
// onMounted
//====================================================
onMounted(() => {
	setTabs(route.path);
});

//====================================================
// Data
//====================================================
const selectedNode = ref('');
const groupTab = ref('');

const tabLabels: Record<string, string> = {
	usersAndPermissions: 'Users and permissions',
	configurationSettings: 'Configuration',
	api: 'API',
	connections: 'Connections',
	audit: 'Audit',
};

// Sections of the chosen category
const currentTabs = computed(() => groups[groupTab.value] ?? []);
const currentTabLabel = computed(() => tabLabels[groupTab.value] ?? '');

//====================================================
// Methods
//====================================================
/**
 *
 */
const setTabs = (current: string) => {
	const value = current.replace(new RegExp(`^${baseUrl}/`), '');
	let found = usersAndPermissions.some((el) => {
		return el.url === value;
	});

	if (found) {
		selectedNode.value = value;
		groupTab.value = 'usersAndPermissions';
		return;
	}

	found = configurationSettings.some((el) => {
		return el.url === value;
	});

	if (found) {
		selectedNode.value = value;
		groupTab.value = 'configurationSettings';
		return;
	}

	found = api.some((el) => {
		return el.url === value;
	});

	if (found) {
		selectedNode.value = value;
		groupTab.value = 'api';
		return;
	}

	found = audit.some((el) => {
		return el.url === value;
	});

	if (found) {
		selectedNode.value = value;
		groupTab.value = 'audit';
		return;
	}

	found = connections.some((el) => {
		return el.url === value;
	});

	if (found) {
		selectedNode.value = value;
		groupTab.value = 'connections';
		return;
	}
};

//====================================================
// Watch
//====================================================
watch(
	() => route.path,
	(current) => {
		setTabs(current);
	},
);

watch(
	() => selectedNode.value,
	(current) => {
		if (current && route.path !== `${baseUrl}/${current}`) {
			router.push(`${baseUrl}/${current}`);
		}
	},
);

watch(
	() => groupTab.value,
	(current, previous) => {
		if (current && previous && current !== previous) {
			if (current === 'usersAndPermissions') {
				if (!usersAndPermissions.some((el) => el.url === selectedNode.value)) {
					selectedNode.value = usersAndPermissions[0]?.url ?? '';
				}
			} else if (current === 'configurationSettings') {
				if (
					!configurationSettings.some((el) => el.url === selectedNode.value)
				) {
					selectedNode.value = configurationSettings[0]?.url ?? '';
				}
			} else if (current === 'api') {
				if (!api.some((el) => el.url === selectedNode.value)) {
					selectedNode.value = api[0]?.url ?? '';
				}
			} else if (current === 'audit') {
				if (!audit.some((el) => el.url === selectedNode.value)) {
					selectedNode.value = audit[0]?.url ?? '';
				}
			} else if (current === 'connections') {
				if (!connections.some((el) => el.url === selectedNode.value)) {
					selectedNode.value = connections[0]?.url ?? '';
				}
			}
		}
	},
);

watch(
	() => navigationSt.getShowDialog,
	(current) => {
		if (!current) {
			// 	// navigation dialog closed (check selected nodes)
			if (!navigationSt.canNavigate) {
				setTabs(route.path);
			}
		}
	},
);
</script>
