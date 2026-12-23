/*
 * Copyright RPSoft 2019,2026. All Rights Reserved.
 * This file is part of RPSoft Tower.
 *
 * Tower is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * Tower is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
 */

/**
 * The categories of Settings and their sections: the tabs and section lists
 * of wide windows, and the section selector of small ones. The paths are
 * those of the routes, under /settings.
 */
export interface SettingsSection {
	label: string;
	url: string;
	icon: string;
}

export interface SettingsCategory {
	name: string;
	label: string;
	sections: Array<SettingsSection>;
}

export const SETTINGS_BASE = '/settings';

export const SETTINGS_CATEGORIES: Array<SettingsCategory> = [
	{
		name: 'usersAndPermissions',
		label: 'Users and permissions',
		sections: [
			{ label: 'Users', url: 'users', icon: 'sym_o_person' },
			{ label: 'Groups', url: 'groups', icon: 'sym_o_group' },
			{
				label: 'Custom permissions',
				url: 'permissions',
				icon: 'sym_o_admin_panel_settings',
			},
			{ label: 'Authentication', url: 'authentication', icon: 'sym_o_passkey' },
		],
	},
	{
		name: 'configurationSettings',
		label: 'Configuration',
		sections: [
			{ label: 'Base models', url: 'models', icon: 'sym_o_schema' },
			{ label: 'Promotions', url: 'promotions', icon: 'sym_o_stairs' },
		],
	},
	{
		name: 'api',
		label: 'API',
		sections: [
			{ label: 'Hooks', url: 'hooks', icon: 'sym_o_webhook' },
			{
				label: 'Endpoints and templates',
				url: 'endpointsAndTemplates',
				icon: 'sym_o_api',
			},
		],
	},
	{
		name: 'connections',
		label: 'Connections',
		sections: [
			{ label: 'LDAP', url: 'connections/ldap', icon: 'sym_o_account_tree' },
			{ label: 'Vault', url: 'connections/vault', icon: 'sym_o_lock' },
			{ label: 'SCP', url: 'connections/scp', icon: 'sym_o_terminal' },
			{
				label: 'Secrets Manager',
				url: 'connections/aws',
				icon: 'sym_o_cloud',
			},
			{ label: 'Key Vault', url: 'connections/azure', icon: 'sym_o_key' },
			{
				label: 'Kubernetes',
				url: 'connections/kubernetes',
				icon: 'sym_o_deployed_code',
			},
		],
	},
	{
		name: 'audit',
		label: 'Audit',
		sections: [{ label: 'Logs', url: 'logs', icon: 'sym_o_receipt_long' }],
	},
];

/** The category and section of a path, if it is one of Settings. */
export const settingsSectionOf = (path: string) => {
	const url = path.replace(new RegExp(`^${SETTINGS_BASE}/`), '');
	for (const category of SETTINGS_CATEGORIES) {
		const section = category.sections.find((el) => el.url === url);
		if (section) return { category, section };
	}
	return null;
};
