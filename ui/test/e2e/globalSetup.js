import { ADMIN_PASSWORD, api, getAdminToken } from './helpers.js';

export default async () => {
	// The new user has to change the password
	await api(
		'POST',
		'/members/changeUserPassword',
		{ newPassword: ADMIN_PASSWORD },
		await getAdminToken(),
	);

	const token = await getAdminToken();

	await api(
		'POST',
		'/baseConfigurations',
		{ name: 'Environment', sequenceNumber: 0, icon: 'sym_o_home' },
		token,
	);
	for (const name of ['PROD', 'TEST']) {
		await api(
			'POST',
			'/configurationModels',
			{
				base: 'Environment',
				name,
				rules: [],
				restrictions: [],
				options: { hasRestrictions: false, forceComment: false },
			},
			token,
		);
	}
	await api(
		'POST',
		'/restConfigurations',
		{
			url: '{Environment}',
			template: '{% for v in variables %}{{v.name}}={{v.value}};{% endfor %}',
			returnType: 'plain text',
			sequenceNumber: 0,
		},
		token,
	);
	await api(
		'POST',
		'/configurations',
		{
			Environment: 'PROD',
			basedOnVersion: 0,
			variables: [{ name: 'greeting', type: 'string', value: 'hello-prod' }],
		},
		token,
	);
	await api(
		'POST',
		'/groups',
		{
			name: 'viewers',
			roles: [
				'configuration.view',
				'configurationModel.view',
				'baseConfigurations.view',
			],
		},
		token,
	);
	await api(
		'POST',
		'/members',
		{
			username: 'viewer',
			password: 'viewer-password',
			newUser: false,
			technicalUser: false,
			display: 'viewer',
			type: 'local',
			groups: ['viewers'],
		},
		token,
	);
};
