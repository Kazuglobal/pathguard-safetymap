import { createRoot } from 'react-dom/client'
import './base.css'
import { YearEndMap } from '@/components/accidents/year-end-map'

createRoot(document.getElementById('map')!).render(<YearEndMap />)
