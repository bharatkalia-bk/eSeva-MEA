import { Link, useParams } from 'react-router-dom';
import { PublicLayout } from '../layout/Layouts';
import { FOOTER_PAGES } from './footerPages';
import styles from './StaticPage.module.css';

const EXTRA_PAGES = [{ slug: 'screen-reader-access', title: 'Screen Reader Access' }] as const;

export function StaticPage() {
  const { slug } = useParams();
  const page = [...FOOTER_PAGES, ...EXTRA_PAGES].find((p) => p.slug === slug);
  if (!page) return <NotFound />;
  return (
    <PublicLayout>
      <div className={styles.wrap}>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
          <Link to="/">Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">{page.title}</span>
        </nav>
        <h1 className={styles.h1}>{page.title}</h1>
        {page.slug === 'screen-reader-access' ? (
          <p>
            eSeva complies with the Guidelines for Indian Government Websites (GIGW 3.0) and WCAG 2.1 level AA, so people with visual
            impairments can use it with screen readers such as NVDA, JAWS, VoiceOver and TalkBack.
          </p>
        ) : page.slug === 'sitemap' ? (
          <ul>
            <li>
              <Link to="/">Home</Link>
            </li>
            <li>
              <Link to="/login">Login</Link>
            </li>
            <li>
              <Link to="/register">Register</Link>
            </li>
            {FOOTER_PAGES.filter((p) => p.slug !== 'sitemap').map((p) => (
              <li key={p.slug}>
                <Link to={`/${p.slug}`}>{p.title}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.placeholder}>[Content to be provided by MEA]</p>
        )}
      </div>
    </PublicLayout>
  );
}

export function NotFound() {
  return (
    <PublicLayout>
      <div className={styles.wrap}>
        <h1 className={styles.h1}>Page not found</h1>
        <p>The page you are looking for does not exist or has moved.</p>
        <p>
          <Link to="/">Go to the home page</Link>
        </p>
      </div>
    </PublicLayout>
  );
}
