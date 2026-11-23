import Link from 'next/link';
import { ArrowUpRight, BookOpen, Rocket } from 'lucide-react';
import { appNames, gitConfig } from '@/lib/shared';
import { localizePath, type Locale } from '@/lib/i18n';
import type { Metadata } from 'next';

const githubUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}`;

const messages = {
  en: {
    eyebrow: 'AI image creation workspace',
    center: 'Documentation',
    description: 'An infinite canvas for image creation that brings canvas composition, AI generation, reference editing, prompt libraries, and reusable assets into one workflow.',
    quickStart: 'Quick Start',
    docs: 'Browse Docs',
    features: 'Explore Features',
  },
  'zh-CN': {
    eyebrow: 'AI 图片创作工作台',
    center: '文档中心',
    description: '面向图片创作的拓全画布，把画布编排、AI 生成、参考图编辑、提示词库和素材沉淀放在同一个工作流里。',
    quickStart: '快速开始',
    docs: '浏览文档',
    features: '功能介绍',
  },
};

export default async function HomePage({ params }: PageProps<'/[lang]'>) {
  const { lang } = await params;
  const locale = lang as Locale;
  const text = messages[locale];
  const appName = appNames[locale];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-16 pt-8 md:px-10 md:pt-14">
      <section className="flex min-h-[460px] flex-col items-start justify-center gap-6 border-b border-zinc-200 pb-12 dark:border-zinc-800">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
          <Rocket className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          {text.eyebrow}
        </div>
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight text-zinc-950 dark:text-zinc-50 md:text-6xl [font-family:var(--font-display)]">
          {appName}
          <span className="block text-zinc-500 dark:text-zinc-400">{text.center}</span>
        </h1>
        <p className="max-w-2xl text-base leading-8 text-zinc-600 dark:text-zinc-400">{text.description}</p>
        <div className="flex flex-wrap gap-3">
          <Link
            href={localizePath(locale, '/docs/overview/quick-start')}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <BookOpen className="size-4" />
            {text.quickStart}
          </Link>
          <Link
            href={localizePath(locale, '/docs')}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-zinc-300 px-5 py-3 text-sm font-medium text-zinc-900 transition hover:border-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-900"
          >
            {text.docs}
          </Link>
          <a
            href={githubUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-zinc-300 px-5 py-3 text-sm font-medium text-zinc-900 transition hover:border-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-900"
          >
            <img src="/github.svg" alt="" className="size-4" />
            GitHub
          </a>
        </div>
      </section>

      <section className="mt-12">
        <Link
          href={localizePath(locale, '/docs/overview/features')}
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-zinc-800 transition hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
        >
          {text.features}
          <ArrowUpRight className="size-4" />
        </Link>
      </section>
    </main>
  );
}

export async function generateMetadata({ params }: PageProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params;
  const locale = lang as Locale;
  const text = messages[locale];

  return {
    title: `${appNames[locale]} ${text.center}`,
    description: text.description,
    alternates: {
      languages: {
        en: '/',
        'zh-CN': '/zh-CN',
      },
    },
  };
}
