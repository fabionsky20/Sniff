import { useArticleActions } from '../useArticleActions.jsx';
import Article from './Article.jsx';

// Nel feed, dopo almeno questo numero di righe compatte il primo articolo con foto va in risalto.
const ROWS_BETWEEN_SPOTLIGHTS = 5;

// Formato di ogni articolo: il primo apre il feed, poi righe con uno 'spotlight' ogni tanto.
// Se al suo turno un articolo non ha la foto, il turno passa al successivo che ce l'ha.
function getFeedVariants(articles) {
  let rows = 0;
  return articles.map((article, index) => {
    if (index === 0) return 'lead';
    if (rows >= ROWS_BETWEEN_SPOTLIGHTS && article.image_url) {
      rows = 0;
      return 'spotlight';
    }
    rows++;
    return 'row';
  });
}

// Elenco di articoli, usato dal feed e dai salvati. Con `featured` alcuni articoli sono in
// evidenza, come in una prima pagina. `onUnsaved` avvisa quando uno viene tolto dai salvati.
export default function ArticleList({ articles, featured = false, onUnsaved }) {
  const { getProps, overlays } = useArticleActions({ onUnsaved });
  const variants = featured ? getFeedVariants(articles) : [];

  return (
    <>
      <ul className="articles">
        {articles.map((article, index) => (
          <li key={article.id}>
            <Article {...getProps(article)} variant={variants[index]} />
          </li>
        ))}
      </ul>
      {overlays}
    </>
  );
}
