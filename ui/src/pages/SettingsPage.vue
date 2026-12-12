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
		<div>
			<h1 class="tw:mb-4">Settings</h1>
			<q-tabs v-model="groupTab" align="left" class="tower-tabs" dense>
				<q-tab label="Users and permissions" name="usersAndPermissions" />
				<q-tab label="Configuration" name="configurationSettings" />
				<q-tab label="API" name="api" />
				<q-tab label="Connections" name="connections" />
				<q-tab label="Audit" name="audit" />
			</q-tabs>
			<q-tabs
				v-model="selectedNode"
				align="left"
				class="tower-subtabs"
				dense
				indicator-color="transparent"
			>
				<q-tab
					v-for="tab of groups[groupTab] ?? []"
					:key="tab.label"
					:label="tab.label"
					:name="tab.url"
				/>
			</q-tabs>
		</div>
		<div class="tw:w-full tw:flex-1 tw:min-h-0 tw:pt-6">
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
</template>

<script lang="ts" setup>
import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { navigationStore } from 'stores/navigation';

//====================================================
// Interfaces
//====================================================
interface Tab {
	label: string;
	url: string;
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
	},
	{
		label: 'Groups',
		url: 'groups',
	},
	{
		label: 'Custom permissions',
		url: 'permissions',
	},
];

const configurationSettings: Array<Tab> = [
	{
		label: 'Base models',
		url: 'models',
	},
	{
		label: 'Promotions',
		url: 'promotions',
	},
];

const api: Array<Tab> = [
	{
		label: 'Hooks',
		url: 'hooks',
	},
	{
		label: 'Endpoints and templates',
		url: 'endpointsAndTemplates',
	},
];

const audit: Array<Tab> = [
	{
		label: 'Logs',
		url: 'logs',
	},
];

const connections: Array<Tab> = [
	{
		label: 'LDAP',
		url: 'connections/ldap',
	},
	{
		label: 'Vault',
		url: 'connections/vault',
	},
	{
		label: 'SCP',
		url: 'connections/scp',
	},
	{
		label: 'Secrets Manager',
		url: 'connections/aws',
	},
	{
		label: 'Key Vault',
		url: 'connections/azure',
	},
	{
		label: 'Kubernetes',
		url: 'connections/kubernetes',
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
