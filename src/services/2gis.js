// src/services/2gis.js

const API_KEY = import.meta.env.VITE_2GIS_API_KEY;
const BASE_URL = 'https://catalog.api.2gis.com/3.0';

/**
 * Поиск адресов с автодополнением
 * @param {string} query - текст для поиска
 * @returns {Promise<Array>} - массив найденных адресов
 */
export async function searchAddresses(query) {
  if (!query || query.length < 3) {
    return [];
  }

  try {
    const response = await fetch(
      `${BASE_URL}/items/byname?key=${API_KEY}&q=${encodeURIComponent(query)}&fields=items.point,items.address`
    );
    
    const data = await response.json();
    
    if (data.result && data.result.items) {
      return data.result.items.map(item => ({
        id: item.id,
        name: item.name,
        address: item.address,
        point: item.point,
        lon: item.point?.lon,
        lat: item.point?.lat
      }));
    }
    
    return [];
  } catch (error) {
    console.error('Ошибка поиска адресов:', error);
    return [];
  }
}

/**
 * Геокодирование адреса (получение координат)
 * @param {string} address - полный адрес
 * @returns {Promise<{lon: number, lat: number}|null>}
 */
export async function geocodeAddress(address) {
  try {
    const response = await fetch(
      `${BASE_URL}/items/byname?key=${API_KEY}&q=${encodeURIComponent(address)}&fields=items.point`
    );
    
    const data = await response.json();
    
    if (data.result && data.result.items && data.result.items.length > 0) {
      const point = data.result.items[0].point;
      return {
        lon: point.lon,
        lat: point.lat
      };
    }
    
    return null;
  } catch (error) {
    console.error('Ошибка геокодирования:', error);
    return null;
  }
}