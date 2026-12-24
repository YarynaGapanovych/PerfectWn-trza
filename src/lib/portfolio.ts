import type { ImageMetadata } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';
import type { Lang } from '../i18n';

export type Project = CollectionEntry<'projects'>;
export type ProjectImage = { name: string; src: ImageMetadata };

// Every file in src/assets/portfolio/ ends up in the build output, even if no page uses it.
// So keep only the photos meant for the website here; others live in /portfolio-archive/.
const files = import.meta.glob<{ default: ImageMetadata }>(
	'/src/assets/portfolio/**/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}',
);

/** Text fields of a project in the given language (each falls back to Polish). */
export function projectText(project: Project, lang: Lang) {
	const { title, summary, location, duration, scope } = project.data;
	const tr = lang === 'pl' ? undefined : project.data.translations?.[lang];
	return {
		title: tr?.title ?? title,
		summary: tr?.summary ?? summary,
		location: tr?.location ?? location,
		duration: tr?.duration ?? duration,
		scope: tr?.scope ?? scope,
	};
}

/** File names in a project folder, sorted (e.g. biuro-01.jpg, biuro-02.jpg…). Nothing is imported. */
function folderFiles(folder: string): string[] {
	const prefix = `/src/assets/portfolio/${folder}/`;
	return Object.keys(files)
		.filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
		.map((path) => path.slice(prefix.length))
		.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/**
 * Names of the photos a project shows: the before/after pairs first, then the ones listed
 * in `photos` (in that order), or every other photo in its folder when `photos` is not set.
 */
function selectedNames(project: Project): string[] {
	const available = folderFiles(project.data.folder);
	const paired = project.data.pairs.flatMap((pair) => [pair.before, pair.after]);
	const photos = [...new Set([...paired, ...(project.data.photos ?? available)])];
	const missing = photos.filter((n) => !available.includes(n));
	if (missing.length) {
		throw new Error(
			`Project "${project.id}": photos not found in src/assets/portfolio/${project.data.folder}/: ${missing.join(', ')}`,
		);
	}
	return photos;
}

async function load(folder: string, name: string): Promise<ProjectImage> {
	const mod = await files[`/src/assets/portfolio/${folder}/${name}`]();
	return { name, src: mod.default };
}

export function countPhotos(project: Project): number {
	return selectedNames(project).length;
}

/** Photos for the gallery: everything selected that is not already in a before/after pair. */
export async function getGalleryImages(project: Project): Promise<ProjectImage[]> {
	const { folder, pairs } = project.data;
	const paired = pairs.flatMap((pair) => [pair.before, pair.after]);
	return Promise.all(selectedNames(project).filter((n) => !paired.includes(n)).map((n) => load(folder, n)));
}

export async function getPairs(project: Project): Promise<{ before: ProjectImage; after: ProjectImage; inProgress: boolean }[]> {
	const { folder, pairs } = project.data;
	return Promise.all(
		pairs.map(async ({ before, after, inProgress }) => ({
			before: await load(folder, before),
			after: await load(folder, after),
			inProgress,
		})),
	);
}

export async function getCover(project: Project): Promise<ImageMetadata | undefined> {
	const { cover, folder, pairs } = project.data;
	const name = cover && folderFiles(folder).includes(cover) ? cover : (pairs[0]?.after ?? selectedNames(project)[0]);
	return name ? (await load(folder, name)).src : undefined;
}

/** All published projects that have at least one photo, in display order. */
export async function getProjects(): Promise<Project[]> {
	const all = await getCollection('projects');
	return all
		.filter((p) => !p.data.draft && selectedNames(p).length > 0)
		.sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
}

/** getStaticPaths for project pages: every project with its neighbours for the prev/next links. */
export async function projectPaths() {
	const projects = await getProjects();
	return projects.map((project, i) => ({
		params: { slug: project.id },
		props: {
			project,
			prev: projects[(i - 1 + projects.length) % projects.length],
			next: projects[(i + 1) % projects.length],
		},
	}));
}
