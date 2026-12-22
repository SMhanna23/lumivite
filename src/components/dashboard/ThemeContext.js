import { createContext, useContext } from "react"

export const ThemeContext = createContext("dark")
export const useDashboardTheme = () => useContext(ThemeContext)
