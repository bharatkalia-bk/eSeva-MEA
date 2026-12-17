import { Route, Routes } from 'react-router-dom';
import { ComingSoon } from './pages/ComingSoon';
import { NotFound, StaticPage } from './pages/staticPages';
import { Styleguide } from './pages/Styleguide';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<ComingSoon />} />
      <Route path="/styleguide" element={<Styleguide />} />
      <Route path="/:slug" element={<StaticPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
