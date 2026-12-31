import { createRoot } from 'react-dom/client'
import './base.css'
import { YearEndMap } from './map/year-end-map'

createRoot(document.getElementById('map')!).render(<YearEndMap />)
