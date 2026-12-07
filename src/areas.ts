// Areas of each chapter city for the "Select Area" box, A to Z. A name that is not here can still be typed.
const BY_CITY: Record<string, string[]> = {
  Surat: [
    'Aai Mata Road', 'Abhva', 'Abrama', 'Adajan', 'Adajan Gam', 'Adajan Patiya', 'Althan', 'Amroli',
    'Anand Mahal Road', 'Anjana', 'Ashwini Kumar', 'Athwa', 'Athwa Lines', 'Bamroli', 'Begampura', 'Bhagal',
    'Bhatar', 'Bhestan', 'Bhimrad', 'Canal Road', 'Causeway Road', 'Chauta Bazar', 'Chhaprabhatha',
    'Chowk Bazar', 'City Light', 'Dabholi', 'Delhi Gate', 'Dindoli', 'Dumas', 'Dumbhal', 'Fulpada', 'Gabheni',
    'Ghod Dod Road', 'Godadara', 'Gopipura', 'Gorat', 'Gotalawadi', 'Haripura', 'Hazira', 'Hirabaug',
    'Honey Park Road', 'Ichchhapor', 'Jahangirabad', 'Jahangirpura', 'Kadodara', 'Kamrej', 'Kansad', 'Kapodra',
    'Karanj', 'Katargam', 'Kathor', 'Khajod', 'Khatodara', 'Kholvad', 'Kosad', 'Kumbhariya', 'Lal Darwaja',
    'Lambe Hanuman Road', 'Laskana', 'Limbayat', 'LP Savani Road', 'Magdalla', 'Magob', 'Mahidharpura',
    'Majura Gate', 'Makkai Pul', 'Mini Bazar', 'Mithi Khadi', 'Mota Varachha', 'Nana Varachha', 'Nanavat',
    'Nanpura', 'Navagam', 'Navapura', 'New Bamroli', 'Olpad', 'Pal', 'Palanpur', 'Palanpur Jakatnaka',
    'Palsana', 'Panas', 'Pandesara', 'Parle Point', 'Parvat Patiya', 'Pasodara', 'Piplod', 'Punagam',
    'Ramnagar', 'Rampura', 'Rander', 'Rander Road', 'Ring Road', 'Rudarpura', 'Rustampura', 'Sachin',
    'Sagrampura', 'Sahara Darwaja', 'Saiyedpura', 'Salabatpura', 'Saroli', 'Sarsana', 'Sarthana', 'Sayan',
    'Shahpore', 'Simada', 'Singanpor', 'Soni Falia', 'Station Road', 'Tadwadi', 'Udhna', 'Udhna Gam', 'Ugat',
    'Umarwada', 'Umra', 'Unn', 'Utran', 'Vadod', 'Varachha Road', 'Variav', 'Ved Road', 'Velanja', 'Vesu',
    'VIP Road', 'Wadi Falia', 'Yogi Chowk',
  ],
  Ankleshwar: [
    'Andada', 'Bhadkodra', 'Chauta Bazar', 'Dadhal', 'Diva Road', 'Gadkhol', 'Gadkhol Patiya', 'Garden City',
    'GIDC', 'Hansot Road', 'Jalaram Nagar', 'Kapodra Patiya', 'Kosamdi', 'Mira Nagar', 'ONGC Colony', 'Panoli',
    'Piraman', 'Rajpipla Chowkdi', 'Sarangpur', 'Shyam Nagar', 'Station Road', 'Surwadi', 'Taiba Nagar',
    'Valia Chowkdi',
  ],
  Vapi: [
    'Balitha', 'Bhilad', 'Chala', 'Chandor', 'Chanod', 'Chharwada', 'Chhiri', 'Daman Road', 'Dungra',
    'Geeta Nagar', 'GIDC', 'Gunjan', 'Imran Nagar', 'Karvad', 'Koparli Road', 'Kunta', 'Morai', 'Namdha',
    'Pardi', 'Salvav', 'Sarigam', 'Silvassa Road', 'Station Road', 'Tarak Pardi', 'Valvada', 'Vapi Town',
    'Vatar',
  ],
  Navsari: [
    'Asha Nagar', 'Bilimora', 'Chhapra Road', 'Chikhli', 'Dudhia Talav', 'Eru Char Rasta', 'Gandevi',
    'Gandevi Road', 'Grid Road', 'Italva', 'Jalalpore', 'Jamalpore', 'Kabilpore', 'Kaliawadi', 'Lunsikui',
    'Maroli', 'Mota Bazar', 'Sayaji Road', 'Station Road', 'Tighra', 'Tower Road', 'Vijalpore',
  ],
};

/** Every listed name once. */
export const AREAS = [...new Set(Object.values(BY_CITY).flat())];

/** The list of one city; all names while no city is known. */
export const areasOf = (city?: string) => BY_CITY[city ?? ''] ?? AREAS;

/** After the city changes: a name picked from another city's list is cleared, a typed one stays. */
export const keepArea = (area: string, city?: string) => (AREAS.includes(area) && !areasOf(city).includes(area) ? '' : area);
